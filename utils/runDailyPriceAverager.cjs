'use strict';

const dailyPriceAverager = require('../dailyPriceAverager.cjs');
const { createNonOverlappingTask } = require('./nonOverlappingTask.cjs');

module.exports = createNonOverlappingTask(dailyPriceAverager);
