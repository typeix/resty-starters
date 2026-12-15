import {AssetsLoaderService} from "@app/components/assets-loader.service";
import {normalize} from "path";

/**
 * `publicPath` is the only place where a request name becomes a path on disk, so
 * the assertions are about that resolution rather than about the file system.
 * `load` is exercised against a file the repository really ships, which keeps the
 * test honest about the encoding and the buffer it hands back.
 */
describe("AssetsLoaderService", () => {

  describe("publicPath", () => {
    it("resolves a name against the public directory of the working directory", () => {
      expect(AssetsLoaderService.publicPath("logo.png"))
        .toEqual(normalize(process.cwd() + "/public/logo.png"));
    });

    it("keeps a nested name inside the public directory", () => {
      expect(AssetsLoaderService.publicPath("css/main.css"))
        .toEqual(normalize(process.cwd() + "/public/css/main.css"));
    });

    it("collapses a redundant segment rather than passing it through", () => {
      expect(AssetsLoaderService.publicPath("./logo.png"))
        .toEqual(normalize(process.cwd() + "/public/logo.png"));
    });
  });

  describe("load", () => {
    it("reads a file that exists and resolves its bytes", async () => {
      const data = await new AssetsLoaderService().load("css/main.css");
      expect(Buffer.isBuffer(data)).toBe(true);
      expect(data.length).toBeGreaterThan(0);
    });

    it("rejects for a name that is not stored", async () => {
      await expect(new AssetsLoaderService().load("does-not-exist.png")).rejects.toThrow();
    });
  });
});