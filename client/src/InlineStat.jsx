import { AppInput } from '@/components/AppControls.jsx';

// Composant réutilisable pour afficher une valeur numérique ou texte avec label inline.
// Props:
// id: identifiant unique pour l'input
// label: texte du label
// value: valeur à afficher (null/undefined => vide)
// format: fonction optionnelle de formatage
// containerStyle, labelStyle, inputStyle: styles inline additionnels
export default function InlineStat({
  id,
  label,
  value,
  format = v => v,
  containerStyle = {},
  labelStyle = {},
  inputStyle = {},
}) {
  const displayValue = (value === null || value === undefined || (typeof value === 'number' && Number.isNaN(value)))
    ? ''
    : format(value);
  return (
    <div style={{ maxWidth: 480, margin: '2px auto 0 auto', ...containerStyle }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <label htmlFor={id} style={{ fontWeight: 'bold', marginBottom: 0, ...labelStyle }}>{label}</label>
        <AppInput
          id={id}
          type="text"
          size="sm"
          className="w-48 max-w-full"
          readOnly
          value={String(displayValue)}
          style={{ fontWeight: inputStyle.fontWeight ?? 'bold', fontSize: inputStyle.fontSize }}
        />
      </div>
    </div>
  );
}
