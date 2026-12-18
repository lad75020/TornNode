// wsHandler.js
const socketEvents = require('../socketEvents.cjs');
const runDailyPriceAverager = require('../utils/runDailyPriceAverager.cjs');
const { User, connectSessionsDb } = require('../utils/userModel.cjs');
const {
    consumeCommand,
    getCommandType,
    isAdmin,
    isAdminCommand
} = require('../utils/wsCommandGuard.cjs');

const MAX_WS_MESSAGE_CHARS = 64 * 1024;

function getJwtUserId(req) {
    if (!req || !req.user) return null;
    return req.user.userID || req.user.id || req.user.sub || null;
}

function normalizeUserId(rawUserId) {
    if (rawUserId == null) return null;
    const text = String(rawUserId).trim();
    if (!text) return null;
    const numeric = Number(text);
    return Number.isFinite(numeric) ? numeric : text;
}

module.exports = (fastify, isTest) => {
    fastify.register(async function (fastify) {
    fastify.get('/ws', {
        websocket: true,
        config: {
            rateLimit: {
                max: 60,
                timeWindow: '1 minute'
            }
        }
    }, (socket , req /*, reply */ ) => {
            const connId = Date.now().toString(36)+Math.random().toString(36).slice(2,7);
            const PING_INTERVAL = parseInt(process.env.WS_PING_INTERVAL_MS || '30000');
            const PONG_TIMEOUT = parseInt(process.env.WS_PONG_TIMEOUT_MS || (PING_INTERVAL * 2).toString());
            const mongoBaseUri = isTest ? process.env.MONGODB_URI_TEST : process.env.MONGODB_URI;
            let lastPong = Date.now();
            try { fastify.log.info({ connId, ip: req.socket.remoteAddress }, '[ws] new /ws connection'); } catch(_) {}

            // Si l'auth JWT a été décodée côté verifyClient, propager un userID dans la session
            try {
                if (!req.session) req.session = {};
                if (!req.session.userID) {
                    const jwtUserId = normalizeUserId(getJwtUserId(req));
                    if (jwtUserId != null) req.session.userID = jwtUserId;
                }
            } catch {}

            async function ensureSocketSession() {
                try {
                    if (req?.session?.TornAPIKey) return true;
                    const candidateUserId = normalizeUserId(req?.session?.userID || getJwtUserId(req));
                    if (candidateUserId == null) return false;

                    if (!req.session) req.session = {};
                    if (!req.session.userID) req.session.userID = candidateUserId;

                    if (!req.__wsSessionHydrationPromise) {
                        req.__wsSessionHydrationPromise = (async () => {
                            await connectSessionsDb(mongoBaseUri);
                            const user = await User.findOne(
                                { id: candidateUserId },
                                { username: 1, TornAPIKey: 1, type: 1, id: 1 }
                            ).lean();
                            if (!user) {
                                try { fastify.log.warn({ connId, userID: candidateUserId }, '[ws] JWT user not found in sessions DB'); } catch (_) {}
                                return false;
                            }

                            req.session.userID = user.id;
                            req.session.username = user.username;
                            req.session.userType = user.type;
                            req.session.TornAPIKey = user.TornAPIKey;

                            if (typeof req.session.save === 'function') {
                                try { await req.session.save(); } catch (_) {}
                            }

                            try { fastify.log.debug({ connId, userID: user.id }, '[ws] session hydrated from JWT'); } catch (_) {}
                            return true;
                        })().finally(() => {
                            req.__wsSessionHydrated = true;
                        });
                    }

                    return Boolean(await req.__wsSessionHydrationPromise) && Boolean(req?.session?.TornAPIKey);
                } catch (err) {
                    try { fastify.log.warn({ connId, err: err.message }, '[ws] session hydration failed'); } catch (_) {}
                    return false;
                }
            }

            socketEvents.emit('newSocket', socket, req);
            // Envoyer l'userID au front pour usage localStorage
            try {
                if (req?.session?.userID) {
                    // Création structure DB user (asynchrone sans bloquer l'envoi du message)
                    const ensureUserDbStructure = require('../utils/ensureUserDbStructure.cjs');
                    ensureUserDbStructure(fastify, req.session.userID, fastify.log).catch(()=>{});
                    socket.send(JSON.stringify({ type:'session', userID: req.session.userID, time: Date.now() }));
                } else if (req?.authError) {
                    // Retourner l'erreur côté client mais ne pas fermer brutalement
                    try { socket.send(JSON.stringify({ type:'auth', ok:false, error:req.authError })); } catch {}
                }
            } catch(_){ }

            // Keep-alive (similaire à /wsb)
            const pingInterval = setInterval(() => {
                if (socket.readyState === 1) {
                    // Vérifie timeout
                    if (Date.now() - lastPong > PONG_TIMEOUT) {
                        try { fastify.log.warn({ connId }, '[ws] pong timeout; closing'); } catch(_){ }
                        try { socket.terminate(); } catch(_){ }
                        clearInterval(pingInterval);
                        return;
                    }
                    try { socket.ping(); } catch(_) {}
                } else {
                    clearInterval(pingInterval);
                }
            }, PING_INTERVAL);

            socket.on('close', (code, reason) => {
                clearInterval(pingInterval);
                fastify.log.info(`[ws] close code=${code} reason=${reason}`);
            });

            socket.on('error', (err) => {
                fastify.log.error(`[ws] socket error: ${err.message}`);
            });

            socket.on('pong', () => { lastPong = Date.now(); });

            socket.on('message', async (raw, isBinary) => {
                const recvTs = Date.now();
                let msg;
                try {
                    if (isBinary) {
                        // Optionnel: garder binaire si besoin futur
                        msg = raw.toString();
                    } else {
                        msg = typeof raw === 'string' ? raw : raw.toString();
                    }
                } catch (_) {
                    msg = '';
                }
                const message = msg.trim();
                if (message.length > MAX_WS_MESSAGE_CHARS) {
                    fastify.log.warn({ connId, len: message.length }, '[ws] oversized message rejected');
                    try { socket.close(1009, 'Message too large'); } catch (_) {}
                    return;
                }
                fastify.log.debug({ connId, size: message.length, isBinary }, '[ws] received');

                switch (message) {
                    case 'ping':
                        fastify.log.debug({ connId }, '[ws] ping');
                        // Rafraîchit aussi le watchdog afin d'éviter la fermeture si les pings WS sont filtrés
                        lastPong = Date.now();
                        try { socket.send('pong'); } catch(_) {}
                        return;
                    default:
                        break;
                }

                const isAuthenticated = await ensureSocketSession();
                if (!isAuthenticated && message !== 'checkSession') {
                    try {
                        socket.send(JSON.stringify({ type: 'auth', ok: false, error: 'authentication required' }));
                    } catch (_) {}
                    return;
                }

                const commandType = getCommandType(message);
                if (isAdminCommand(commandType) && !isAdmin(req.session)) {
                    try {
                        socket.send(JSON.stringify({ type: commandType, ok: false, error: 'admin authorization required' }));
                    } catch (_) {}
                    return;
                }

                const userId = req?.session?.userID || getJwtUserId(req);
                const commandLimit = consumeCommand(userId || `socket:${connId}`, commandType);
                if (!commandLimit.allowed) {
                    try {
                        socket.send(JSON.stringify({
                            type: commandType,
                            ok: false,
                            error: 'rate limit exceeded',
                            retryAfterMs: commandLimit.retryAfterMs
                        }));
                    } catch (_) {}
                    return;
                }

                switch (message) {
                    case 'torn':
                        fastify.log.info({ connId }, '[ws] torn command');
                                                // Marquer l'état d'import logs + suivi progress
                                                socket.__importingLogs = true;
                                                socket.__logsProgress = 0;
                                                socket.__logsImportStartedAt = Date.now();
                                                // Wrapper pour intercepter les messages sortants progress  (monkey-patch temporaire send)
                                                const origSend = socket.send.bind(socket);
                                                socket.send = function patchedSend(payload, ...rest) {
                                                    try {
                                                        if (typeof payload === 'string' && payload.startsWith('{')) {
                                                            try {
                                                                const j = JSON.parse(payload);
                                                                if (j && j.type === 'importProgress' && j.kind === 'logs' && typeof j.percent === 'number') {
                                                                    socket.__logsProgress = j.percent;
                                                                    if (socket.__logsProgress >= 100 && socket.__importingLogs) {
                                                                        // Fin import logs: restaurer send
                                                                        socket.__importingLogs = false;
                                                                        socket.send = origSend;
                                                                        // Déclenche attacks si demandé ou auto si pas de demande explicite déjà en file
                                                                        if (socket.__deferredTornAttacks || socket.__autoTriggerAttacksAfterLogs) {
                                                                            const shouldAuto = socket.__deferredTornAttacks || socket.__autoTriggerAttacksAfterLogs;
                                                                            socket.__deferredTornAttacks = false;
                                                                            socket.__autoTriggerAttacksAfterLogs = false;
                                                                            try { require('../ws/wsTornAttacks.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                                                                        }
                                                                    }
                                                                } else if (j && j.type === 'importedData' && typeof j.logsImported === 'number') {
                                                                    // Log importedData (ancienne logique) -> rien, géré par percent maintenant
                                                                }
                                                            } catch { /* ignore parse */ }
                                                        }
                                                    } catch {}
                                                    return origSend(payload, ...rest);
                                                };
                                                // Lancer import logs
                                                require('../ws/wsTorn.cjs')(socket, req, fastify);
                        return;
                    case 'tornAttacks':
                                                if (socket.__importingLogs) {
                                                        // Toujours différer jusqu'à >=100% ou timeout
                                                        fastify.log.info({ connId, progress: socket.__logsProgress }, '[ws] tornAttacks command deferred (logs importing)');
                                                        socket.__deferredTornAttacks = true;
                                                        try { socket.send(JSON.stringify({ type:'deferred', reason:'logsImportInProgress', target:'tornAttacks', progress: socket.__logsProgress })); } catch {}
                                                        // Mettre en place un watchdog timeout si jamais 100% ne vient pas (ex: import très court ou bloqué)
                                                        if (!socket.__attacksWatchdog) {
                                                            socket.__attacksWatchdog = setTimeout(() => {
                                                                if (socket.__importingLogs && socket.__logsProgress < 100) {
                                                                    fastify.log.warn({ connId, progress: socket.__logsProgress }, '[ws] attacks watchdog firing before 100%');
                                                                    socket.__autoTriggerAttacksAfterLogs = true; // se déclenchera quand patch send voit 100%
                                                                }
                                                            }, Number(process.env.ATTACKS_DEFER_TIMEOUT_MS || 45000));
                                                        }
                                                        return;
                                                }
                                                if (socket.__logsProgress != null && socket.__logsProgress < 100) {
                                                        // Cas où import s’est terminé sans atteindre 100 (edge) -> forcer log puis lancer
                                                        fastify.log.warn({ connId, progress: socket.__logsProgress }, '[ws] tornAttacks started with progress<100 (edge)');
                                                }
                                                fastify.log.info({ connId }, '[ws] tornAttacks command (logs completed)');
                                                try { require('../ws/wsTornAttacks.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        return;
                    case 'checkSession':
                        fastify.log.info({ connId }, '[ws] checkSession command');
                        require('../ws/wsCheckSession.cjs')( socket, req);
                        return;
                    case 'networth':
                        fastify.log.info({ connId }, '[ws] networth command');
                        require('../ws/wsInsertNetworth.cjs')( req, fastify, socket);
                        return;
                    case 'stats':
                        fastify.log.info({ connId }, '[ws] stats command');
                        try { require('../ws/wsCompanyStock.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        try { require('../ws/wsStats.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        try { require('../ws/wsCompanyProfile.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        try { require('../ws/wsCompanyDetails.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        return;
                    case 'destroySession':
                        fastify.log.info({ connId }, '[ws] destroySession command');
                        require('../ws/wsDestroySession.cjs')(socket, req);
                        return;
                    case 'deduplicate':
                        fastify.log.info({ connId }, '[ws] deduplicate command');
                        require('../ws/wsDeduplicate')(fastify, socket);
                        return;
                    case 'racingskill': {
                        fastify.log.info({ connId }, '[ws] racingskill command');
                        try { require('../ws/wsRacingSkill.cjs')(socket, req, fastify); } catch(e){ fastify.log.error(e); }
                        return;
                    }
                    case 'lastNetworth': {
                        fastify.log.info({ connId }, '[ws] lastNetworth command');
                        try {
                            require('../ws/wsLastNetworthStats.cjs')(socket, req, fastify);
                        } catch(e) {
                            fastify.log.error(`[ws] lastNetworth handler error: ${e.message}`);
                            try { socket.send(JSON.stringify({ type: 'lastNetworth', error: e.message })); } catch(_) {}
                        }
                        return;
                    }
                    case 'getNetworth': {
                        fastify.log.info({ connId }, '[ws] getNetworth command');
                        try { require('../ws/wsGetNetworth.cjs')(socket, req, fastify); } catch(e){
                            fastify.log.error(`[ws] getNetworth handler error: ${e.message}`);
                            try { socket.send(JSON.stringify({ type:'getNetworth', error: e.message })); } catch(_) {}
                        }
                        return;
                    }
                    case 'dailyPriceAveragesAll': {
                        fastify.log.info({ connId }, '[ws] dailyPriceAveragesAll command');
                        try { require('../ws/wsDailyPriceAverages.cjs')(socket, req, fastify); } catch(e){
                            fastify.log.error(`[ws] dailyPriceAveragesAll handler error: ${e.message}`);
                            try { socket.send(JSON.stringify({ type:'dailyPriceAveragesAll', ok:false, error:e.message })); } catch(_) {}
                        }
                        return;
                    }
                    case 'pointPrice': {
                        fastify.log.info({ connId }, '[ws] pointPrice command');
                        try { require('../ws/wsPointPrice.cjs')(socket, req, fastify); } catch(e){
                            fastify.log.error(`[ws] pointPrice handler error: ${e.message}`);
                            try { socket.send(JSON.stringify({ type:'pointPrice', ok:false, error:e.message })); } catch(_) {}
                        }
                        return;
                    }
                    default: {
                        // Permettre JSON messages futurs
                        if (message.startsWith('{') || message.startsWith('[')) {
                            try {
                                const parsed = JSON.parse(message);
                                if (parsed) {
                                    if (parsed.type === "companyTrainRange") {
                                      try {
                                        return require("../ws/wsCompanyTrainRange.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getTornAttacks"
                                    ) {
                                      try {
                                        return require("../ws/wsGetTornAttacks.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (parsed.type === "wsTornTest") {
                                      try {
                                        return require("../ws/wsTorn.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          {
                                            dryRun: true,
                                            from: parsed.from,
                                            to: parsed.to,
                                            requestId: parsed.requestId,
                                          },
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        try {
                                          socket.send(
                                            JSON.stringify({
                                              type: "wsTornTestResult",
                                              ok: false,
                                              requestId: parsed.requestId,
                                              error: e.message,
                                            }),
                                          );
                                        } catch (_) {}
                                        return;
                                      }
                                    } else if (parsed.type === "wsStatsTest") {
                                      try {
                                        return require("../ws/wsStats.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          {
                                            dryRun: true,
                                            cat: parsed.cat,
                                            requestId: parsed.requestId,
                                          },
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        try {
                                          socket.send(
                                            JSON.stringify({
                                              type: "wsStatsTestResult",
                                              ok: false,
                                              requestId: parsed.requestId,
                                              error: e.message,
                                            }),
                                          );
                                        } catch (_) {}
                                        return;
                                      }
                                    } else if (parsed.type === "updatePrice") {
                                      try {
                                        return require("../ws/wsUpdatePrice.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                          fastify.redis,
                                          { isTest },
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getAllTornItems"
                                    ) {
                                      try {
                                        return require("../ws/wsGetAllTornItems.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getAllTornLogs"
                                    ) {
                                      try {
                                        return require("../ws/wsGetAllTornLogs.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (parsed.type === "stopImport") {
                                      // Définir les flags d'arrêt pour les imports en cours
                                      try {
                                        const kinds = Array.isArray(
                                          parsed.kinds,
                                        )
                                          ? parsed.kinds
                                          : ["logs", "attacks"];
                                        socket.__stopImport =
                                          socket.__stopImport || {};
                                        kinds.forEach((k) => {
                                          socket.__stopImport[k] = true;
                                        });
                                        try {
                                          socket.send(
                                            JSON.stringify({
                                              type: "stopImportAck",
                                              kinds,
                                              time: Date.now(),
                                            }),
                                          );
                                        } catch (_) {}
                                      } catch (e) {
                                        fastify.log.error(e);
                                      }
                                      return;
                                    } else if (
                                      parsed.type === "dailyPriceAverage"
                                    ) {
                                      (async () => {
                                        try {
                                          const started = await runDailyPriceAverager({
                                            redisClient: fastify.redis,
                                            fastify,
                                          });
                                          if (!started) {
                                            try {
                                              socket.send(JSON.stringify({
                                                type: "dailyPriceAverage",
                                                ok: false,
                                                error: "already running",
                                                time: Date.now(),
                                              }));
                                            } catch (_) {}
                                            return;
                                          }
                                          const resp = {
                                            type: "dailyPriceAverage",
                                            ok: true,
                                            time: Date.now(),
                                          };
                                          try {
                                            socket.send(JSON.stringify(resp));
                                          } catch (_) {}
                                        } catch (e) {
                                          const resp = {
                                            type: "dailyPriceAverage",
                                            ok: false,
                                            error: e.message,
                                            time: Date.now(),
                                          };
                                          fastify.log.debug(
                                            {
                                              connId,
                                              parsedType: parsed && parsed.type,
                                            },
                                            "[ws] JSON parsed",
                                          );
                                          try {
                                            socket.send(JSON.stringify(resp));
                                          } catch (_) {}
                                        }
                                      })();
                                      return;
                                    } else if (parsed.type === "companyStock") {
                                      try {
                                        return require("../ws/wsCompanyStock.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getCompanyStock"
                                    ) {
                                      try {
                                        return require("../ws/wsGetCompanyStock.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getCompanyStockHistory"
                                    ) {
                                      try {
                                        return require("../ws/wsGetCompanyStockHistory.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "companyProfile"
                                    ) {
                                      try {
                                        return require("../ws/wsCompanyProfile.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getCompanyProfile"
                                    ) {
                                      try {
                                        return require("../ws/wsGetCompanyProfile.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getCompanyProfileHistory"
                                    ) {
                                      try {
                                        return require("../ws/wsGetCompanyProfileHistory.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "companyDetails"
                                    ) {
                                      try {
                                        return require("../ws/wsCompanyDetails.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (
                                      parsed.type === "getCompanyDetailsHistory"
                                    ) {
                                      try {
                                        return require("../ws/wsGetCompanyDetailsHistory.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                          parsed,
                                        );
                                      } catch (e) {
                                        fastify.log.error(e);
                                        return;
                                      }
                                    } else if (parsed.type === "dailyPriceAveragesAll") {
                                      fastify.log.info(
                                        { connId },
                                        "[ws] dailyPriceAveragesAll command (json)",
                                      );
                                      try {
                                        return require("../ws/wsDailyPriceAverages.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                        );
                                      } catch (e) {
                                        fastify.log.error(
                                          `[ws] dailyPriceAveragesAll handler error: ${e.message}`,
                                        );
                                        try {
                                          socket.send(
                                            JSON.stringify({
                                              type: "dailyPriceAveragesAll",
                                              ok: false,
                                              error: e.message,
                                            }),
                                          );
                                        } catch (_) {}
                                      }
                                      return;
                                    } else if (parsed.type === "pointPrice") {
                                      fastify.log.info(
                                        { connId },
                                        "[ws] pointPrice command (json)",
                                      );
                                      try {
                                        return require("../ws/wsPointPrice.cjs")(
                                          socket,
                                          req,
                                          fastify,
                                        );
                                      } catch (e) {
                                        fastify.log.error(
                                          `[ws] pointPrice handler error: ${e.message}`,
                                        );
                                        try {
                                          socket.send(
                                            JSON.stringify({
                                              type: "pointPrice",
                                              ok: false,
                                              error: e.message,
                                            }),
                                          );
                                        } catch (_) {}
                                      }
                                      return;
                                    }
                                }
                                // Autres JSON non traités
                                fastify.log.info('[ws] JSON message reçu sans routeur type:', parsed);
                                return;
                            } catch(e) {
                                fastify.log.warn(`[ws] JSON invalid: ${e.message}`);
                            }
                        }
                        fastify.log.info(`[ws] Unknown ws message: ${message}`);
                        try { socket.send('Unknown message'); } catch(_) {}
                    }
                }
            });
        });
    });
};
