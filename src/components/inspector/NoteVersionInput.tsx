import { Input } from '@/components/ui/input';
import { displayNoteVersion } from '@/features/inspector/note-filters';

export function NoteVersionInput({ value, onChange, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange'> & { value: string; onChange: (value: string) => void }) {
  return <Input {...props} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={value}
    onChange={event => onChange(event.target.value)} onBlur={() => onChange(displayNoteVersion(value))} />;
}