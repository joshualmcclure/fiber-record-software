import { pathToFileURL } from "node:url";

const srcRoot = new URL("../src/", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  let next = specifier;
  if (specifier.startsWith("@/")) {
    next = pathToFileURL(new URL(specifier.slice(2), srcRoot).pathname).href;
  }
  try {
    return await nextResolve(next, context);
  } catch (error) {
    if (next.startsWith(".") || next.startsWith("file:")) {
      for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
        try {
          return await nextResolve(next + ext, context);
        } catch {
          // try the next extension
        }
      }
    }
    throw error;
  }
}
