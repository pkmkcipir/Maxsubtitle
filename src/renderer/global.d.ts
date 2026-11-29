import { MaxSubtitleAPI } from '../shared/types';

declare global {
  interface Window {
    maxSubtitle?: MaxSubtitleAPI;
  }
}

export {};
