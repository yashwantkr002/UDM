export {
  createExtractorRegistry,
  type ExtractorRegistration,
  type ExtractorRegistry,
  type RegistryConfig,
  type RegistryError,
  type RegistryManager,
  type RegistryReader,
  type RegistryRow,
  type RegistrySnapshot,
  type SiteSelection,
} from './registry.js';
export { nasaRegistration } from './sites/nasa/index.js';
export { archiveRegistration } from './sites/archive/index.js';
export { framatubeRegistration, parseFramatubeVideo } from './sites/framatube/index.js';
export { tilvidsRegistration, parseTilvidsVideo } from './sites/tilvids/index.js';
