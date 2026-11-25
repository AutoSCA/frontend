import type { koMessages } from './ko/messages';

export type Locale = 'ko';

type DeepStringify<T> = T extends string
  ? string
  : T extends readonly string[]
    ? readonly string[]
    : { readonly [K in keyof T]: DeepStringify<T[K]> };

export type LocaleMessages = DeepStringify<typeof koMessages>;

type LeafPath<T, Prefix extends string = ''> = {
  [K in keyof T & (string | number)]: T[K] extends string
    ? `${Prefix}${K}`
    : T[K] extends readonly unknown[]
      ? never
      : LeafPath<T[K], `${Prefix}${K}.`>;
}[keyof T & (string | number)];

export type MessageKey = LeafPath<typeof koMessages>;

export type MessageParams = Record<string, string | number>;

export interface CweLocaleResources {
  readonly names: Readonly<Record<number, string>>;
  readonly specialNames: Readonly<Record<string, string>>;
}

export interface LocaleBundle {
  readonly htmlLang: string;
  readonly messages: LocaleMessages;
  readonly cwe: CweLocaleResources;
}
