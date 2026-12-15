import {AgentController} from "@app/modules/agents/agent.controller";

/**
 * `parseClassification` is a private member, so it is reached through an instance.
 *
 * A cast rather than an export: the method is an implementation detail of the controller and exporting it
 * would advertise a second way to build a classification. Testing it through the instance keeps the public
 * surface honest while still covering every branch, which is what matters — the parser is where a model's
 * prose answer becomes a label, and getting that wrong puts a confident-looking answer on the wire that
 * nothing ever said.
 */
function parse(text: unknown): {label: string; confidence: number; raw?: string} {
  const controller = new AgentController();
  return (controller as any).parseClassification(text);
}

/**
 * Reading a classification out of a model's answer.
 *
 * A model answers with text, and text is not JSON, so the four branches here are all reachable in
 * practice rather than defensive: prose around the object, a fenced block, valid JSON with the wrong
 * shape, and no JSON at all.
 */
describe("parseClassification", () => {

  it("reads a bare JSON object", () => {
    expect(parse("{\"label\":\"billing\",\"confidence\":0.9}"))
      .toEqual({label: "billing", confidence: 0.9});
  });

  it("ignores prose wrapped around the object", () => {
    expect(parse("Sure! Here it is: {\"label\":\"technical\",\"confidence\":0.4} Hope that helps."))
      .toEqual({label: "technical", confidence: 0.4});
  });

  it("ignores a code fence", () => {
    expect(parse("```json\n{\"label\":\"other\",\"confidence\":0.1}\n```"))
      .toMatchObject({label: "other", confidence: 0.1});
  });

  it("defaults a missing confidence to zero", () => {
    expect(parse("{\"label\":\"billing\"}")).toEqual({label: "billing", confidence: 0});
  });

  /**
   * Valid JSON that is not a classification must come back as `unparsed` rather than as a wrong label.
   * Guessing here would put a confident-looking answer on the wire that nothing ever said.
   */
  it("refuses JSON that has no label", () => {
    expect(parse("{\"kind\":\"billing\"}")).toMatchObject({label: "unparsed", confidence: 0});
  });

  it("reports unparseable text with the raw answer", () => {
    expect(parse("I think this is a billing question"))
      .toMatchObject({label: "unparsed", confidence: 0, raw: "I think this is a billing question"});
  });

  it("handles a non-string result", () => {
    expect(parse({label: "billing", confidence: 0.5})).toMatchObject({label: "billing"});
  });

  it("handles nothing at all", () => {
    expect(parse(undefined)).toMatchObject({label: "unparsed", confidence: 0});
  });

  it("truncates a long raw answer", () => {
    const result = parse("x".repeat(500));
    expect(result.raw).toHaveLength(200);
  });
});
