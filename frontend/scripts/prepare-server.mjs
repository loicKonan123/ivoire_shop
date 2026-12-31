import { cp } from "node:fs/promises";

// Le serveur autonome doit embarquer les mêmes fichiers en local et dans Docker.
for (const directory of ["public", ".next/static"]) {
  await cp(directory, ".next/standalone/" + directory, { recursive: true });
}
