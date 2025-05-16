export function booleanNode(inputs: unknown[], type: "and" | "or"): boolean {
  if (type === "and") return inputs.every((input) => input);
  if (type === "or") return inputs.some((input) => input);
  throw new Error(`Invalid boolean type: ${type}`);
}
