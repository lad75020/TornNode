import { GlassButton } from './liquid-glass/glass-button';
import { GlassInput } from './liquid-glass/glass-input';
import {
  GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogFooter, GlassDialogTitle
} from './liquid-glass/glass-dialog';

const tones = {
  neutral: 'bg-slate-200 text-slate-950 dark:bg-slate-700 dark:text-white',
  primary: 'bg-blue-700 text-white dark:bg-blue-700',
  danger: 'bg-red-700 text-white dark:bg-red-800'
};

export function AppButton({ tone = 'neutral', material = 'tinted', className = '', ...props }) {
  return <GlassButton material={material} className={`${material === 'tinted' ? tones[tone] : ''} no-underline ${className}`} {...props} />;
}

export function AppInput({ className = 'w-full', clearable = false, ...props }) {
  return <GlassInput material="tinted" className={`${tones.neutral} ${className}`} clearable={clearable} {...props} />;
}

export function AppDialog({ open, onClose, title, children, wide = false }) {
  return (
    <GlassDialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <GlassDialogContent initialFocus="content" className={wide ? 'app-glass-dialog-wide' : undefined}>
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <div className="min-h-0 overflow-auto text-start w-full">{children}</div>
        <GlassDialogFooter><GlassDialogClose>Close</GlassDialogClose></GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
}
