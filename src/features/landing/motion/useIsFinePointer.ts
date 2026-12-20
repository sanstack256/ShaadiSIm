import { useMedia } from './media';

export function useIsFinePointer() {
  return useMedia('(hover:hover) and (pointer:fine)');
}
