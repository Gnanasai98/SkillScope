/** Minimal glob matcher: *, ** and ? on forward-slash paths. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

export function matchGlob(glob: string, path: string): boolean {
  const p = path.replace(/\\/g, "/").replace(/^\.\//, "");
  const g = glob.replace(/^\.\//, "");
  // A pattern without a slash matches the file name anywhere, like .gitignore.
  if (!g.includes("/")) return globToRegExp(g).test(p.split("/").pop() ?? p);
  return globToRegExp(g).test(p);
}
