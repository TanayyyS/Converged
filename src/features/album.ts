import album from './diary.json';
export { album };
export const groups = ['Landscapes', 'Adventure', 'People & Places', 'Food & Cafés', 'Travel & Stays'];
export const folders = groups.map((_, i) => album.filter((p) => p.folder === i));
