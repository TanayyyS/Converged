import {
  Armchair,
  BookOpen,
  Building,
  Building2,
  CalendarDays,
  Car,
  CircleHelp,
  Compass,
  Copy,
  FileText,
  Flower2,
  Folder as FolderGlyph,
  FolderHeart,
  Laugh,
  MapPin,
  MonitorSmartphone,
  MoonStar,
  Mountain,
  Palette,
  PartyPopper,
  PawPrint,
  Plane,
  Shapes,
  Sunset,
  UserRound,
  UsersRound,
  UtensilsCrossed,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORIES, NEEDS_REVIEW } from '@/features/classification/categories';
import type { CategoryId, Folder } from '@/types/photo';

const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  people: UserRound,
  group: UsersRound,
  nature: Mountain,
  water: Waves,
  sunset: Sunset,
  food: UtensilsCrossed,
  travel: Plane,
  architecture: Building2,
  city: Building,
  animals: PawPrint,
  flowers: Flower2,
  vehicles: Car,
  adventure: Compass,
  events: PartyPopper,
  interior: Armchair,
  art: Palette,
  documents: FileText,
  screenshots: MonitorSmartphone,
  memes: Laugh,
  study: BookOpen,
  night: MoonStar,
  other: Shapes,
  'needs-review': CircleHelp,
};

const TITLE_TO_ID = new Map<string, CategoryId>(
  [...CATEGORIES, NEEDS_REVIEW].map((c) => [c.title, c.id] as const),
);

/** Picks a representative icon for a folder from its kind, title and first member. */
export function folderIcon(folder: Folder, photos?: Record<string, { category?: CategoryId }>): LucideIcon {
  if (folder.kind === 'duplicates') return Copy;
  if (folder.kind === 'date') return CalendarDays;
  if (folder.kind === 'location') return MapPin;
  if (folder.kind === 'custom') return folder.userCreated ? FolderHeart : FolderGlyph;
  const firstId = folder.photoIds[0];
  const id = TITLE_TO_ID.get(folder.title) ?? (firstId ? photos?.[firstId]?.category : undefined);
  return (id && CATEGORY_ICONS[id]) || FolderGlyph;
}

export function categoryIcon(id: CategoryId): LucideIcon {
  return CATEGORY_ICONS[id];
}
