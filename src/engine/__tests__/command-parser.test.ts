import { describe, expect, it } from "vitest";
import { parseCommand } from "../command-parser";

describe("parseCommand", () => {
  it("parses a taxi Command into a callsign and destination node id", () => {
    const parsed = parseCommand("SAS123 TAXI STAND_1");
    expect(parsed).toEqual({
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_1",
    });
  });

  it("is case-insensitive on the TAXI keyword and normalizes callsign/destination case", () => {
    const parsed = parseCommand("sas123 taxi stand_1");
    expect(parsed).toEqual({
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_1",
    });
  });

  it("tolerates surrounding and repeated whitespace", () => {
    const parsed = parseCommand("  SAS123   TAXI   STAND_1  ");
    expect(parsed).toEqual({
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_1",
    });
  });

  it("rejects an empty Command", () => {
    const parsed = parseCommand("");
    expect(parsed.kind).toBe("parse_error");
  });

  it("rejects a Command with an unknown Target keyword", () => {
    const parsed = parseCommand("SAS123 PUSHBACK STAND_1");
    expect(parsed).toEqual({
      kind: "parse_error",
      reason: expect.stringContaining("PUSHBACK"),
    });
  });

  it("rejects a taxi Command missing its destination", () => {
    const parsed = parseCommand("SAS123 TAXI");
    expect(parsed.kind).toBe("parse_error");
  });

  it("rejects a taxi Command with trailing extra tokens", () => {
    const parsed = parseCommand("SAS123 TAXI STAND_1 EXTRA");
    expect(parsed.kind).toBe("parse_error");
  });

  it("parses the two-token 'TAXI STAND <n>' form into the equivalent destination node id", () => {
    const parsed = parseCommand("SAS123 TAXI STAND 1");
    expect(parsed).toEqual({
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_1",
    });
  });

  it("parses the two-token 'TAXI GATE <label>' form into a Gate label, not a node id", () => {
    const parsed = parseCommand("SAS123 TAXI GATE B2");
    expect(parsed).toEqual({
      kind: "taxi",
      callsign: "SAS123",
      destinationGateLabel: "B2",
    });
  });

  it("parses a HOLD SHORT Command into a callsign", () => {
    const parsed = parseCommand("sas123 hold short");
    expect(parsed).toEqual({ kind: "hold_short", callsign: "SAS123" });
  });

  it("rejects a HOLD Command missing the SHORT keyword", () => {
    const parsed = parseCommand("SAS123 HOLD");
    expect(parsed.kind).toBe("parse_error");
  });

  it("parses a CONTINUE Command releasing Hold Short / Give Way", () => {
    const parsed = parseCommand("sas123 continue");
    expect(parsed).toEqual({ kind: "continue", callsign: "SAS123" });
  });

  it("parses a LINEUP Command into a callsign", () => {
    const parsed = parseCommand("sas123 lineup");
    expect(parsed).toEqual({ kind: "line_up", callsign: "SAS123" });
  });

  it("parses a TAKEOFF Command into a callsign", () => {
    const parsed = parseCommand("sas123 takeoff");
    expect(parsed).toEqual({ kind: "takeoff", callsign: "SAS123" });
  });

  it("rejects a LINEUP Command with unexpected extra tokens", () => {
    const parsed = parseCommand("SAS123 LINEUP RWY35");
    expect(parsed.kind).toBe("parse_error");
  });

  it("rejects a TAKEOFF Command with unexpected extra tokens", () => {
    const parsed = parseCommand("SAS123 TAKEOFF NOW");
    expect(parsed.kind).toBe("parse_error");
  });

  it("parses a landing clearance Command into a callsign, with no destination", () => {
    const parsed = parseCommand("NAX456 LAND");
    expect(parsed).toEqual({ kind: "land", callsign: "NAX456" });
  });

  it("is case-insensitive on the LAND keyword and normalizes callsign case", () => {
    const parsed = parseCommand("nax456 land");
    expect(parsed).toEqual({ kind: "land", callsign: "NAX456" });
  });

  it("rejects a landing clearance Command with unexpected extra tokens", () => {
    const parsed = parseCommand("NAX456 LAND RWY17");
    expect(parsed.kind).toBe("parse_error");
  });
});
