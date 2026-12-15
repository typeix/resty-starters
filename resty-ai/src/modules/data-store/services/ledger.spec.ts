/**
 * The ledger and the audit trail, against a stubbed data source.
 *
 * The stub is not laziness. The mongodb driver's handshake is rejected under jest's module registry —
 * "Missing required sub-document 'driver' in the client metadata document" — while the identical code
 * connects fine under plain node, so a live connection is not available to a spec. That is a property of
 * the toolchain, and `api-typeorm-mongo` hit the same wall.
 *
 * What these specs assert is the part that is ours: that a write **never throws**, because a reporting
 * table going down must not turn a successful model answer into a 500. That is the behaviour a caller
 * depends on, and it is only visible when the write fails.
 */

import {UsageLedgerService} from "@app/modules/data-store/services/usage-ledger.service";
import {ToolAuditService} from "@app/modules/data-store/services/tool-audit.service";
import {ConversationService} from "@app/modules/data-store/services/conversation.service";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {UsageRecord} from "@app/modules/data-store/entity/usage-record.entity";
import {Conversation} from "@app/modules/data-store/entity/conversation.entity";

/**
 * The Mongo repository surface the services use.
 *
 * **`find`, not `createQueryBuilder`.** The TypeORM Mongo driver implements neither of the query builder
 * methods, and it throws `TypeORMError: Query Builder is not supported by MongoDB` — at runtime, not at
 * boot, so the endpoint answers 500 only once someone actually asks. A spec that stubbed the builder
 * would have passed while the endpoint was broken, which is exactly how this was missed.
 */
function findStub(rows: Array<any> = []): any {
  return {
    insert: async () => ({}),
    save: async (entity: any) => entity,
    find: async () => rows
  };
}

/**
 * A data source whose repository does whatever the spec says.
 *
 * `repository` is a function returning a promise, matching the real signature, including the
 * `undefined` case for "no connection".
 */
function dataSourceWith(options: {
  repository?: any;
} = {}): MongoDataSource {
  const repository = options.repository === undefined
    ? findStub()
    : options.repository;
  return {repository: async () => repository} as unknown as MongoDataSource;
}


/**
 * A logger that records, so a swallowed failure can be asserted rather than trusted.
 */
function loggerWith(): {logger: any; errors: Array<any>} {
  const errors: Array<any> = [];
  return {
    errors,
    logger: {error: (...args: Array<any>) => errors.push(args), warn: () => undefined}
  };
}

describe("UsageLedgerService", () => {

  it("appends a record", async () => {
    const inserted: Array<any> = [];
    const source = dataSourceWith({repository: {insert: async (row: any) => void inserted.push(row)}});
    const service = new UsageLedgerService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await service.append({model: "fake>m1", caller: "ada", totalTokens: 18} as Partial<UsageRecord>);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({caller: "ada", totalTokens: 18});
  });

  /**
   * The behaviour a caller depends on. A ledger that could fail the request would make the agent
   * availability depend on a reporting table.
   */
  it("swallows a failing write and logs it", async () => {
    const {logger, errors} = loggerWith();
    const source = dataSourceWith({repository: {insert: async () => {
      throw new Error("mongo is down");
    }}});
    const service = new UsageLedgerService();
    Object.assign(service, {mongoDataSource: source, logger});
    await expect(service.append({model: "fake>m1"} as Partial<UsageRecord>)).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
  });

  it("returns nothing when there is no connection", async () => {
    const source = {repository: async () => undefined} as unknown as MongoDataSource;
    const service = new UsageLedgerService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await expect(service.append({model: "fake>m1"} as Partial<UsageRecord>)).resolves.toBeUndefined();
    await expect(service.recent(10)).resolves.toEqual([]);
    await expect(service.tokensFor("ada")).resolves.toBe(0);
  });

  it("sums the tokens of one caller", async () => {
    const rows = [{totalTokens: 10}, {totalTokens: 5}];
    const source = dataSourceWith({repository: findStub(rows)});
    const service = new UsageLedgerService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await expect(service.tokensFor("ada")).resolves.toBe(15);
  });

  it("reads the recent rows", async () => {
    const source = dataSourceWith({repository: findStub([{model: "fake>m1"}])});
    const service = new UsageLedgerService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await expect(service.recent(5)).resolves.toHaveLength(1);
  });
});

describe("ToolAuditService", () => {

  it("records a decision with the input JSON encoded", async () => {
    const inserted: Array<any> = [];
    const source = dataSourceWith({repository: {insert: async (row: any) => void inserted.push(row)}});
    const service = new ToolAuditService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await service.record({tool: "orders.refund", caller: "ada", decision: "granted", input: {id: "ORD-42"}});
    expect(inserted[0]).toMatchObject({tool: "orders.refund", caller: "ada", decision: "granted"});
    expect(inserted[0].input).toBe("{\"id\":\"ORD-42\"}");
  });

  /**
   * A circular input is not worth failing a call over, and the audit row is still worth writing — it
   * says who asked for what, which is the part that matters.
   */
  it("survives an input that cannot be serialised", async () => {
    const inserted: Array<any> = [];
    const circular: any = {};
    circular.self = circular;
    const source = dataSourceWith({repository: {insert: async (row: any) => void inserted.push(row)}});
    const service = new ToolAuditService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await service.record({tool: "orders.find", caller: "ada", decision: "granted", input: circular});
    expect(inserted[0].input).toBe("[unserializable]");
  });

  it("swallows a failing write", async () => {
    const {logger, errors} = loggerWith();
    const source = dataSourceWith({repository: {insert: async () => {
      throw new Error("mongo is down");
    }}});
    const service = new ToolAuditService();
    Object.assign(service, {mongoDataSource: source, logger});
    await expect(service.record({tool: "orders.find", caller: "ada", decision: "denied"}))
      .resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
  });

  it("reads the denials of one tool", async () => {
    const source = dataSourceWith({
      repository: findStub([{tool: "orders.refund", reason: "nope"}])
    });
    const service = new ToolAuditService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await expect(service.denialsFor("orders.refund")).resolves.toHaveLength(1);
  });

  it("returns nothing when there is no connection", async () => {
    const source = {repository: async () => undefined} as unknown as MongoDataSource;
    const service = new ToolAuditService();
    Object.assign(service, {mongoDataSource: source, logger: loggerWith().logger});
    await expect(service.record({tool: "orders.find", caller: "ada", decision: "denied"}))
      .resolves.toBeUndefined();
    await expect(service.denialsFor("orders.find")).resolves.toEqual([]);
  });
});

/**
 * The regression this bug needed.
 *
 * `createQueryBuilder` is not implemented by the TypeORM Mongo driver, so a service that used it passed
 * every spec — the stub answered — and failed at runtime with
 * `TypeORMError: Query Builder is not supported by MongoDB`. Asserting the shape of the stub is what
 * makes the suite catch it instead of a manual curl.
 */
describe("the repositories never ask for a query builder", () => {
  it("reads through find only", async () => {
    const createQueryBuilder = jest.fn(() => {
      throw new Error("QueryBuilder is not supported by MongoDB");
    });
    const repository = {
      insert: async () => ({}),
      save: async (entity: any) => entity,
      find: async () => [],
      createQueryBuilder
    };
    const source = dataSourceWith({repository});

    const ledger = new UsageLedgerService();
    Object.assign(ledger, {mongoDataSource: source, logger: loggerWith().logger});
    await ledger.tokensFor("ada");
    await ledger.recent(5);

    const audit = new ToolAuditService();
    Object.assign(audit, {mongoDataSource: source, logger: loggerWith().logger});
    await audit.denialsFor("orders.refund");

    expect(createQueryBuilder).not.toHaveBeenCalled();
  });
});

describe("ConversationService", () => {

  it("opens a conversation and returns its id", async () => {
    const saved: Array<any> = [];
    const source = dataSourceWith({repository: {save: async (row: any) => void saved.push(row)}});
    const service = new ConversationService();
    Object.assign(service, {mongoDataSource: source});
    const id = await service.open("ada", "fake>m1");
    expect(id).toBeTruthy();
    expect(saved[0]).toMatchObject({owner: "ada", turns: 0, state: "open"});
  });

  it("counts a turn and charges its tokens", async () => {
    const conversation = Object.assign(new Conversation(), {turns: 1, tokens: 10});
    const source = dataSourceWith({repository: {save: async (row: any) => row}});
    const service = new ConversationService();
    Object.assign(service, {mongoDataSource: source});
    const updated = await service.append(conversation, [{role: "user", content: "hi"}], 5);
    expect(updated.turns).toBe(2);
    expect(updated.tokens).toBe(15);
    expect(JSON.parse(updated.messages)).toEqual([{role: "user", content: "hi"}]);
  });

  it("closes a conversation", async () => {
    const conversation = Object.assign(new Conversation(), {state: "open"});
    const source = dataSourceWith({repository: {save: async (row: any) => row}});
    const service = new ConversationService();
    Object.assign(service, {mongoDataSource: source});
    await expect(service.close(conversation)).resolves.toMatchObject({state: "closed"});
  });

  /**
   * Every method degrades to the value it was given rather than throwing, so a conversation still works
   * — in memory — when the database is unreachable.
   */
  it("degrades to the in-memory value when there is no connection", async () => {
    const source = {repository: async () => undefined} as unknown as MongoDataSource;
    const service = new ConversationService();
    Object.assign(service, {mongoDataSource: source});
    const conversation = Object.assign(new Conversation(), {turns: 0, tokens: 0});
    expect(await service.open("ada", "m")).toBeTruthy();
    expect(await service.find("id", "ada")).toBeUndefined();
    expect((await service.append(conversation, [], 1)).turns).toBe(1);
    expect((await service.close(conversation)).state).toBe("closed");
  });
});
