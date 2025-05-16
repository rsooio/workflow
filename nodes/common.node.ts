export function toStringNode(input: unknown): string {
  return String(input);
}

export function toNumberNode(input: unknown): number {
  return Number(input);
}

export function toBooleanNode(input: unknown): boolean {
  return Boolean(input);
}

type x = {
  type: "string";
  value: string;
};

type ADT<T extends string, V> = { type: T; value: V; x: x };

export function matchNode<T extends ADT<any, any>>(
  input: T
): { [K in T["type"]]: Extract<T, { type: K }>["value"] } {
  return { [input.type]: input.value } as any;
}

const a = matchNode({ type: "string", value: "a" } as
  | ADT<"string", string>
  | ADT<"number", number>);
