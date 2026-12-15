import {Injector} from "@typeix/resty";
import {DefaultAuthenticator, identityOf} from "@typeix/resty-security";
import {SessionController} from "@app/modules/session/session.controller";
import {UsersStore} from "@app/identity/users.store";
import {createJwtVerifier} from "@app/identity/tokens";

const ada = identityOf({
  name: "ada",
  grants: ["ROLE_EDITOR"],
  attributes: {tenant: "acme", email: "ada@acme.test"}
});

describe("SessionController", () => {
  let controller: SessionController;

  beforeEach(async () => {
    const injector = await Injector.createAndResolve(SessionController, [
      UsersStore,
      {provide: DefaultAuthenticator, useFactory: () => new DefaultAuthenticator()}
    ]);
    controller = injector.get(SessionController);
  });

  describe("issue", () => {
    it("returns a bearer token and its lifetime", () => {
      const result = controller.issue(ada);
      expect(result.tokenType).toEqual("Bearer");
      expect(result.expiresIn).toEqual(3600);
      expect(typeof result.accessToken).toEqual("string");
    });

    it("returns a token the shared verifier accepts", async () => {
      const identity = await createJwtVerifier().resolve(controller.issue(ada).accessToken);
      expect(identity.name).toEqual("ada");
      expect(identity.grants).toEqual(["ROLE_EDITOR"]);
    });

    it("signs the identity it is given, not a stored one", async () => {
      const other = identityOf({name: "bob", grants: ["ROLE_VIEWER"]});
      const identity = await createJwtVerifier().resolve(controller.issue(other).accessToken);
      expect(identity.name).toEqual("bob");
    });
  });

  describe("me", () => {
    it("returns the identity fields", () => {
      expect(controller.me(ada)).toEqual({
        name: "ada",
        grants: ["ROLE_EDITOR"],
        attributes: {tenant: "acme", email: "ada@acme.test"},
        authenticated: true,
        issuedAt: undefined,
        expiresAt: undefined
      });
    });

    it("passes through the token timestamps when present", () => {
      const stamped = {...ada, issuedAt: 1, expiresAt: 2};
      expect(controller.me(stamped)).toMatchObject({issuedAt: 1, expiresAt: 2});
    });
  });

  describe("accounts", () => {
    it("lists the demo accounts", () => {
      const result = controller.accounts();
      expect(result.accounts.map(item => item.name).sort()).toEqual(["ada", "admin", "bob"]);
    });

    it("counts the checkers on the injected authenticator", () => {
      expect(controller.accounts().checkers).toEqual(0);
    });

    it("never exposes a password or hash", () => {
      const serialised = JSON.stringify(controller.accounts());
      expect(serialised).not.toContain("password");
      expect(serialised).not.toContain("scrypt$");
    });
  });
});
