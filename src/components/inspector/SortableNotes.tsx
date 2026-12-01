import { createContext, useContext, type ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
const HandleContext = createContext<ReturnType<typeof useSortable> | null>(null);
export function SortableNotes({ ids, onMove, children }: { ids: string[]; onMove: (from: string, to: string) => void; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) onMove(String(active.id), String(over.id)); }}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
  </DndContext>;
}
export function SortableNote({ id, disabled, children, className }: { id: string; disabled?: boolean; children: ReactNode; className?: string }) {
  const sortable = useSortable({ id, disabled: !!disabled });
  return <HandleContext.Provider value={sortable}><div ref={sortable.setNodeRef} data-sortable-note={id} className={className} style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}>{children}</div></HandleContext.Provider>;
}
export function NoteDragHandle({ id, disabled }: { id: string; disabled?: boolean }) {
  const sortable = useContext(HandleContext);
  return <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0 touch-none cursor-grab active:cursor-grabbing" aria-label={`拖拽排序笔记 #${id}`} title="拖拽调整顺序" disabled={disabled} ref={sortable?.setActivatorNodeRef} {...sortable?.attributes} {...sortable?.listeners}><GripVertical className="h-4 w-4" /></Button>;
}