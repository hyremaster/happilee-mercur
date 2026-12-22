import en from "./en.json"

export type TranslationTree = { [key: string]: string | TranslationTree }

/** English is always loaded: it fills in whatever another language lacks. */
export const english = en as TranslationTree

/** The other languages are downloaded only when someone uses them. */
const loaders: Partial<Record<string, () => Promise<{ default: unknown }>>> = {
  bg: () => import("./bg.json"),
  de: () => import("./de.json"),
  el: () => import("./el.json"),
  es: () => import("./es.json"),
  fr: () => import("./fr.json"),
  he: () => import("./he.json"),
  hu: () => import("./hu.json"),
  it: () => import("./it.json"),
  ja: () => import("./ja.json"),
  pl: () => import("./pl.json"),
  ptBR: () => import("./ptBR.json"),
  ptPT: () => import("./ptPT.json"),
  th: () => import("./th.json"),
  tr: () => import("./tr.json"),
  uk: () => import("./uk.json"),
  ro: () => import("./ro.json"),
  mk: () => import("./mk.json"),
  mn: () => import("./mn.json"),
  ar: () => import("./ar.json"),
  zhCN: () => import("./zhCN.json"),
  fa: () => import("./fa.json"),
  cs: () => import("./cs.json"),
  ru: () => import("./ru.json"),
  lt: () => import("./lt.json"),
  vi: () => import("./vi.json"),
  ko: () => import("./ko.json"),
  nl: () => import("./nl.json"),
  bs: () => import("./bs.json"),
  id: () => import("./id.json"),
  zhTW: () => import("./zhTW.json"),
}

/** A language's texts, or null when the panel isn't translated to it. */
export const loadTranslation = async (code: string): Promise<TranslationTree | null> => {
  if (code === "en") {
    return english
  }
  const load = loaders[code]
  return load ? ((await load()).default as TranslationTree) : null
}
