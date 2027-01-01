import type { Category, CategoryKind } from '@/types/budget';

const comparable = (name: string) => name.trim().toLowerCase();

/** Validate new/renamed active categories without changing existing records. */
export function categoryNameError(name: string, kind: CategoryKind, categories: readonly Category[], exceptId?: string): string | null {
  const normalized = comparable(name);
  if (!normalized) return 'Enter a category name.';
  if (categories.some(c => !c.deleted_at && c.kind === kind && c.id !== exceptId && comparable(c.name) === normalized)) {
    return 'A category with this name already exists for this transaction type. Choose the existing category or use a different name.';
  }
  return null;
}
