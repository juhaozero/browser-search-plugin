import { bootSearchPage } from "../src/boot.mjs";

export interface PrefsStore {
  load(): Promise<object>;
  save?(next: object): Promise<object>;
  subscribe?(listener: (next: object) => void): () => void;
}

export interface LocaleStore {
  load(): Promise<string>;
}

export interface BootDependencies {
  prefs?: object;
  prefsStore?: PrefsStore;
  localeStore?: LocaleStore;
  fetchDocument?: (url: string, signal?: AbortSignal) => Promise<Document>;
  attachScroll?: boolean;
  watchDom?: boolean;
  isCurrent?: () => boolean;
}

const validStore: PrefsStore = {
  async load() {
    return {};
  },
  async save(next) {
    return next;
  },
  subscribe() {
    return () => {};
  },
};

const validLocaleStore: LocaleStore = {
  async load() {
    return "en";
  },
};

const validBootDependencies: BootDependencies = {
  prefsStore: validStore,
  localeStore: validLocaleStore,
  fetchDocument: async () => document,
  isCurrent: () => true,
};

void validBootDependencies;

type RuntimeDependencies = NonNullable<Parameters<typeof bootSearchPage>[3]>;
const runtimePrefsStore: RuntimeDependencies["prefsStore"] = validStore;
const runtimeLocaleStore: RuntimeDependencies["localeStore"] = validLocaleStore;
void runtimePrefsStore;
void runtimeLocaleStore;
