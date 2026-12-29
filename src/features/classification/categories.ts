import type { CategoryId } from '@/types/photo';

export type CategoryDef = {
  id: CategoryId;
  title: string;
  /** Short label for chips / folder subtitles */
  blurb: string;
  /** CLIP zero-shot prompts (ensembled and averaged offline). */
  prompts: string[];
  /** Display order weight for the folder layout (lower = earlier). */
  order: number;
};

/**
 * Category taxonomy for zero-shot CLIP classification.
 * Prompts describe visible content only — never identity or sensitive traits.
 * The precomputed text embeddings live in prompts.embeddings.json and are
 * regenerated with `npm run models:embeddings`.
 */
export const CATEGORIES: CategoryDef[] = [
  {
    id: 'people',
    title: 'People & Portraits',
    blurb: 'Portraits and people',
    order: 1,
    prompts: [
      'a close-up portrait photo of a person',
      'a photo of a person posing for the camera',
      'a selfie taken with a phone',
      'a candid photo of a person',
    ],
  },
  {
    id: 'group',
    title: 'Group Photos',
    blurb: 'Friends and family together',
    order: 2,
    prompts: [
      'a group photo of friends standing together',
      'a family photo with several people',
      'many people posing together for a picture',
      'a team or group celebrating together',
    ],
  },
  {
    id: 'nature',
    title: 'Nature & Landscapes',
    blurb: 'Mountains, forests and vistas',
    order: 3,
    prompts: [
      'a scenic landscape photo of mountains and a lake',
      'a wide view of green hills and a valley',
      'a forest with tall trees',
      'a mountain range under a cloudy sky',
      'a snowy mountain peak',
    ],
  },
  {
    id: 'water',
    title: 'Beaches & Water',
    blurb: 'Coasts, rivers and waterfalls',
    order: 4,
    prompts: [
      'a sandy beach with ocean waves',
      'a waterfall in the mountains',
      'a river flowing through rocks',
      'a clear turquoise lake or sea',
    ],
  },
  {
    id: 'sunset',
    title: 'Sunrise & Sunset',
    blurb: 'Golden hour skies',
    order: 5,
    prompts: [
      'a sunset with an orange and pink sky',
      'a sunrise over the horizon',
      'a golden hour sky at dusk',
      'the sun low on the horizon',
    ],
  },
  {
    id: 'food',
    title: 'Food & Drinks',
    blurb: 'Meals, snacks and drinks',
    order: 6,
    prompts: [
      'a plate of food on a table',
      'a meal in a restaurant',
      'a cup of coffee or tea',
      'a dessert or snack',
      'a bowl of fresh food',
    ],
  },
  {
    id: 'travel',
    title: 'Travel & Places',
    blurb: 'Landmarks and destinations',
    order: 7,
    prompts: [
      'a famous landmark or monument',
      'a tourist attraction with visitors',
      'a scenic travel destination',
      'a historic building or temple',
    ],
  },
  {
    id: 'architecture',
    title: 'Architecture',
    blurb: 'Buildings and structures',
    order: 8,
    prompts: [
      'the facade of a building',
      'modern architecture from outside',
      'a bridge or tower',
      'a temple or monument with detailed architecture',
    ],
  },
  {
    id: 'city',
    title: 'Streets & Cities',
    blurb: 'Urban scenes and roads',
    order: 9,
    prompts: [
      'a city skyline with tall buildings',
      'a busy street with cars and traffic',
      'an urban road between buildings',
      'a city street at night with lights',
    ],
  },
  {
    id: 'animals',
    title: 'Animals & Pets',
    blurb: 'Pets and wildlife',
    order: 10,
    prompts: [
      'a photo of a dog',
      'a photo of a cat',
      'a pet animal indoors',
      'a wild animal in nature',
      'a bird',
    ],
  },
  {
    id: 'flowers',
    title: 'Flowers & Plants',
    blurb: 'Blooms and greenery',
    order: 11,
    prompts: [
      'a close-up of colourful flowers',
      'flowers in a garden',
      'a plant with green leaves',
      'blooming blossoms on a branch',
    ],
  },
  {
    id: 'vehicles',
    title: 'Vehicles',
    blurb: 'Cars, bikes and transit',
    order: 12,
    prompts: [
      'a car on a road',
      'a motorcycle parked on a street',
      'a train on railway tracks',
      'an airplane in the sky',
    ],
  },
  {
    id: 'adventure',
    title: 'Sports & Adventure',
    blurb: 'Outdoor activity and sport',
    order: 13,
    prompts: [
      'people hiking on a mountain trail',
      'a person skiing or snowboarding on snow',
      'adventure sports in the mountains',
      'a cyclist riding a bicycle',
      'people playing a sport on a field',
    ],
  },
  {
    id: 'events',
    title: 'Events & Celebrations',
    blurb: 'Parties, weddings and gatherings',
    order: 14,
    prompts: [
      'a birthday party with a cake and decorations',
      'a wedding ceremony',
      'a concert stage with lights and a crowd',
      'people celebrating at a party',
    ],
  },
  {
    id: 'interior',
    title: 'Hotels & Interiors',
    blurb: 'Rooms and indoor spaces',
    order: 15,
    prompts: [
      'a hotel room with a bed',
      'a living room interior with furniture',
      'a restaurant or cafe interior',
      'a bedroom or cozy indoor space',
    ],
  },
  {
    id: 'art',
    title: 'Art & Creativity',
    blurb: 'Artwork and design',
    order: 16,
    prompts: [
      'a painting or drawing',
      'a piece of artwork on display',
      'a street mural or graffiti art',
      'a sculpture or craft object',
    ],
  },
  {
    id: 'documents',
    title: 'Documents & Receipts',
    blurb: 'Tickets, papers and scans',
    order: 17,
    prompts: [
      'a paper receipt',
      'a printed document with text on it',
      'a ticket or boarding pass',
      'a scanned page of a book or form',
      'a bill or invoice on paper',
    ],
  },
  {
    id: 'screenshots',
    title: 'Screenshots',
    blurb: 'Captured screens and interfaces',
    order: 18,
    prompts: [
      'a screenshot of a mobile app interface',
      'a screenshot of a website on a computer screen',
      'a photo of a computer screen showing text',
      'a software user interface on a display',
    ],
  },
  {
    id: 'memes',
    title: 'Memes & Graphics',
    blurb: 'Shared graphics and captions',
    order: 19,
    prompts: [
      'an internet meme with a caption',
      'a graphic image with bold text on it',
      'a funny illustration with words',
      'a screenshot of a chat conversation',
    ],
  },
  {
    id: 'study',
    title: 'Study & Work',
    blurb: 'Desks, books and screens',
    order: 20,
    prompts: [
      'a laptop on a desk with a notebook',
      'a study workspace with books and notes',
      'a computer desk setup',
      'someone working at a desk',
    ],
  },
  {
    id: 'night',
    title: 'Night Photography',
    blurb: 'Stars and night scenes',
    order: 21,
    prompts: [
      'the night sky full of stars',
      'a long exposure night photograph',
      'a city at night with lights',
      'the moon in a dark sky',
    ],
  },
  {
    id: 'other',
    title: 'Other',
    blurb: 'Uncategorised scenes',
    order: 22,
    prompts: [
      'an everyday object',
      'an abstract or random photo',
      'a close-up of a random item',
      'a miscellaneous photograph',
    ],
  },
];

export const NEEDS_REVIEW: CategoryDef = {
  id: 'needs-review',
  title: 'Needs Review',
  blurb: 'Uncertain results',
  order: 99,
  prompts: [],
};

export const CATEGORY_BY_ID: Record<CategoryId, CategoryDef> = Object.fromEntries(
  [...CATEGORIES, NEEDS_REVIEW].map((c) => [c.id, c]),
) as Record<CategoryId, CategoryDef>;

export const FOLDER_ORDER: CategoryId[] = CATEGORIES.map((c) => c.id);
