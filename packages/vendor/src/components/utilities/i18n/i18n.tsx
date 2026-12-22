import i18n, { type BackendModule } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { type PropsWithChildren, useEffect, useState } from "react";
import { initReactI18next } from "react-i18next";

import { defaultI18nOptions } from "../../../i18n/config";
import { english, loadTranslation, type TranslationTree } from "../../../i18n/translations";
import customI18nResources from "virtual:mercur/i18n";
import config from "virtual:mercur/config";

function deepMerge(target: TranslationTree, source: TranslationTree): TranslationTree {
  const result = { ...target };
  for (const [key, value] of Object.entries(source)) {
    const current = result[key];
    result[key] =
      typeof value === "object" && typeof current === "object" ? deepMerge(current, value) : value;
  }
  return result;
}

const withCustom = (code: string, texts: TranslationTree): TranslationTree =>
  deepMerge(texts, (customI18nResources[code]?.translation ?? {}) as TranslationTree);

/** Downloads a language the first time it is used. */
const onDemand: BackendModule = {
  type: "backend",
  init: () => undefined,
  read: (code, _namespace, callback) => {
    loadTranslation(code).then(
      (texts) => callback(null, withCustom(code, texts ?? {})),
      // English is shown instead.
      (error: Error) => callback(error, false),
    );
  },
};

let started = false;

const start = () => {
  if (started) {
    return;
  }
  started = true;

  i18n
    .use(
      new LanguageDetector(null, {
        lookupCookie: "lng",
        lookupLocalStorage: "lng",
      }),
    )
    .use(onDemand)
    .use(initReactI18next)
    .init({
      ...defaultI18nOptions,
      ...(config.i18n?.defaultLanguage && {
        lng: config.i18n.defaultLanguage,
      }),
      partialBundledLanguages: true,
      resources: { en: { translation: withCustom("en", english) } },
      react: { useSuspense: false },
    });
};

/** Shows the app once the user's language is ready: at once for English. */
export const I18n = ({ children }: PropsWithChildren) => {
  const [ready, setReady] = useState(() => {
    start();
    return !!i18n.isInitialized;
  });

  useEffect(() => {
    if (ready) {
      return;
    }
    const done = () => setReady(true);
    if (i18n.isInitialized) {
      done();
      return;
    }
    i18n.on("initialized", done);
    return () => i18n.off("initialized", done);
  }, [ready]);

  return ready ? <>{children}</> : null;
};

export { i18n };
