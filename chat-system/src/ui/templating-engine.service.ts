import {readFileSync, readdirSync, statSync} from "fs";
import {join, normalize} from "path";
import {Injectable} from "@typeix/resty";
/**
 * Namespace import, not named imports: `registerHelper` and `registerPartial`
 * are methods that need `this` bound to the Handlebars instance. Destructured,
 * they throw `Cannot read properties of undefined (reading 'helpers')`.
 */
import * as Handlebars from "handlebars";

/** `compile()` returns a delegate; the package types expose it as `TemplateDelegate` */
type Template = (context: any) => string;

/**
 * Tinted-initials avatar, matching the "Slate" design reference.
 *
 * The colour is derived from the name with the same FNV-style hash the demo uses,
 * so a conversation keeps the same avatar across reloads without storing one.
 * Everything is escaped: a name is user input.
 */
const AVATAR_TINTS: Array<[string, string]> = [
  ["#DBEAFE", "#1D4ED8"], ["#EDE9FE", "#6D28D9"], ["#CFFAFE", "#0E7490"],
  ["#DCFCE7", "#15803D"], ["#FEF3C7", "#B45309"], ["#FCE7F3", "#BE185D"],
  ["#E2E8F0", "#334155"], ["#FFE4E6", "#BE123C"]
];

function avatarSvg(name: string): string {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const [background, ink] = AVATAR_TINTS[(hash >>> 0) % AVATAR_TINTS.length];
  const parts = name.trim().split(/\s+/);
  const initials = ((parts[0] ?? "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
  const label = initials.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="${background}"/>` +
    `<text x="24" y="24" text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="650" ` +
    `fill="${ink}" font-family="-apple-system,Segoe UI,Inter,Helvetica,Arial,sans-serif">${label}</text></svg>`;
}

/**
 * Server-side rendering with handlebars.
 *
 * Templates live in `views/`, partials in `views/partials/` and are registered
 * once, on first use. Compilation is cached per file, so a render costs a map
 * lookup plus the template call — the same approach `web-app-file-upload` uses.
 */
@Injectable()
export class TemplateEngineService {

  readonly templates: Map<string, Template> = new Map();
  private partialsLoaded = false;
  private helpersLoaded = false;

  /**
   * Absolute path of the views directory.
   *
   * Resolved from `process.cwd()` rather than `__dirname` so the same path works
   * from `src/` under ts-node and from `dist/` when compiled — the templates are
   * not copied into `dist/`, they stay at the project root.
   */
  static viewsDir(): string {
    return normalize(process.cwd() + "/views");
  }

  /** absolute path of one template file, given the name used in the decorators */
  static templatePath(name: string): string {
    return join(TemplateEngineService.viewsDir(), `${name}.hbs`);
  }

  /** render to a string, for a caller that needs the markup itself */
  render(name: string, data: Record<string, any> = {}): string {
    return this.template(name)(data);
  }

  /** render to a buffer, which is what resty writes to the response */
  compileAndRender(name: string, data: Record<string, any> = {}): Buffer {
    return Buffer.from(this.render(name, data));
  }

  /**
   * Compiled template for a name, memoised by absolute path.
   *
   * Helpers and partials are loaded on first call rather than in a constructor:
   * the injector may build this service before the working directory is what the
   * caller expects, and one load per process is enough.
   */
  private template(name: string): Template {
    this.loadHelpers();
    this.loadPartials();
    const path = TemplateEngineService.templatePath(name);
    if (!this.templates.has(path)) {
      this.templates.set(path, Handlebars.compile(readFileSync(path, {encoding: "utf8"})));
    }
    return this.templates.get(path);
  }

  /**
   * `{{json value}}` for embedding state in the page.
   *
   * `<` is escaped so a value containing `</script>` cannot close the tag it is
   * embedded in — the standard XSS hole of "JSON inside a script block".
   */
  private loadHelpers(): void {
    if (this.helpersLoaded) {
      return;
    }
    this.helpersLoaded = true;
    Handlebars.registerHelper("json", (value: unknown) => JSON.stringify(value ?? null).replace(/</g, "\\u003c"));
    Handlebars.registerHelper("avatar", (name: unknown) => avatarSvg(String(name ?? "?")));
  }

  /**
   * Register every file in `views/partials` under its base name, so a template
   * writes `{{> layout}}` and gets `views/partials/layout.hbs`.
   */
  private loadPartials(): void {
    if (this.partialsLoaded) {
      return;
    }
    this.partialsLoaded = true;
    const dir = join(TemplateEngineService.viewsDir(), "partials");
    let entries: Array<string> = [];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry);
      if (!entry.endsWith(".hbs") || !statSync(path).isFile()) {
        continue;
      }
      Handlebars.registerPartial(entry.replace(/\.hbs$/, ""), readFileSync(path, {encoding: "utf8"}));
    }
  }
}
