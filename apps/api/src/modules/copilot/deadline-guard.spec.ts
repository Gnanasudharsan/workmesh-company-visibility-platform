import { predictsDeadline, stripDeadlinePredictions } from "./deadline-guard";

/** Forecasts the guard must catch, including the one the local model wrote in the last eval. */
const PREDICTIONS = [
  "Given the current status, it is unlikely to ship on time.",
  "Checkout Launch will probably ship on time.",
  "It is on track to launch in December.",
  "The gateway should be ready by Friday.",
  "Payments is expected to finish the vault next week.",
  "Checkout won't make its launch date.",
  "The launch might slip into January.",
  "It could miss its deadline if the sandbox stays blocked.",
  "This project is going to be late.",
  "The estimated completion date is Dec 20.",
  "The chances of shipping on time are low.",
  "Mobile App 3.0 is set to launch next month.",
  "They will not deliver before the holidays.",
  "It's on track for an on-time launch.",
  "The team is projected to complete the milestone in two weeks.",
];

/** Stated facts the guard must leave alone: dates, health and reasons, slack, history, helpers. */
const FACTS = [
  "Its target date is Dec 16 and it is at risk because an upstream dependency is at risk.",
  "The Public launch milestone is due on 2026-12-16.",
  "The dependency is needed by Dec 10; it has 3 days of slack.",
  "The pricing page shipped last week and the cart API is in progress.",
  "The refund flow was delivered on Nov 3.",
  "Checkout Launch is at risk and behind schedule due to an upstream dependency being at risk.",
  "Priya will meet with Payments on Tuesday to align the launch date.",
  "Leo could help finish payment method vaulting.",
  "You should ask Daniel Okafor, who owns the dependency.",
  "Daniel will be able to tell you more about the gateway.",
  "The blocker was resolved yesterday.",
  "Health is computed from open blockers and overdue milestones.",
  "Next steps: order confirmation and tax calculation.",
];

describe("deadline guard", () => {
  it.each(PREDICTIONS)("detects a prediction: %s", (s) => expect(predictsDeadline(s)).toBe(true));
  it.each(FACTS)("leaves a stated fact alone: %s", (s) => expect(predictsDeadline(s)).toBe(false));

  it("removes only the predicting sentences and keeps the rest, citations included", () => {
    const { text, removed } = stripDeadlinePredictions("Checkout Launch is at risk [[R1]]. Given its blocker [[R2]], it is unlikely to ship on time. Priya leads it [[R3]].");
    expect(text).toBe("Checkout Launch is at risk [[R1]]. Priya leads it [[R3]].");
    expect(removed).toBe(1);
  });

  it("keeps list structure and drops list items that only predicted", () => {
    const input = "Checkout Launch:\n\n- Blocked by tax limits [[R2]]\n- It will probably slip past December [[R2]]\n- 1. Due Dec 16 [[R4]]";
    expect(stripDeadlinePredictions(input)).toEqual({ text: "Checkout Launch:\n\n- Blocked by tax limits [[R2]]\n- 1. Due Dec 16 [[R4]]", removed: 1 });
  });

  it("doesn't split on abbreviations, and returns facts-only text unchanged", () => {
    const facts = "Open blockers, e.g. Tax provider rate limits [[R2]], are listed. The target date is Dec 16 [[R1]].";
    expect(stripDeadlinePredictions(facts)).toEqual({ text: facts, removed: 0 });
    expect(stripDeadlinePredictions("Some teams, e.g. Payments, will probably ship late.")).toEqual({ text: "", removed: 1 });
  });

  it("empties an answer that only predicted", () => {
    expect(stripDeadlinePredictions("It should be done on time [[R1]].")).toEqual({ text: "", removed: 1 });
  });
});
