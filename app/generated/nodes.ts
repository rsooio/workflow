// 自动生成的节点定义文件
// 请勿手动修改，使用 npm run generate-nodes 重新生成

export interface NodeParameter {
  name: string;
  type: string;
  isGeneric: boolean;
}

export interface TypeParameter {
  name: string;
  constraint?: string;
  default?: string;
}

export interface TypeDefinition {
  name: string;
  definition: string;
  sourceFile: string;
  dependencies: string[];
}

export interface NodeDefinition {
  name: string;
  parameters: NodeParameter[];
  typeParameters: TypeParameter[];
  returnType: string;
  description?: string;
  sourceFile: string;
}

// 类型定义收集 - 仅包含节点函数使用到的类型
export const typeDefinitions: Record<string, TypeDefinition> = {
  "ADT": {
    name: "ADT",
    definition: "type ADT<T extends string, V> = { type: T; value: V; x: x };",
    sourceFile: "nodes/common.node.ts",
    dependencies: ["T","V"]
  },
};

export const nodeDefinitions: Record<string, NodeDefinition> = {
  "booleanNode": {
    name: "booleanNode",
    parameters: [
      { name: "inputs", type: "unknown[]", isGeneric: false },
      { name: "type", type: "\"and\" | \"or\"", isGeneric: false }
    ],
    typeParameters: [

    ],
    returnType: "boolean",
    sourceFile: "boolean.node"
  },
  "idNode": {
    name: "idNode",
    parameters: [
      { name: "input", type: "T", isGeneric: true }
    ],
    typeParameters: [
      { name: "T" }
    ],
    returnType: "T",
    sourceFile: "id.node"
  },
  "matchNode": {
    name: "matchNode",
    parameters: [
      { name: "input", type: "T", isGeneric: true }
    ],
    typeParameters: [
      { name: "T", constraint: "ADT<any, any>" }
    ],
    returnType: "{ [K in T[\"type\"]]: Extract<T, { type: K; }>[\"value\"]; }",
    sourceFile: "common.node"
  },
  "toBooleanNode": {
    name: "toBooleanNode",
    parameters: [
      { name: "input", type: "unknown", isGeneric: false }
    ],
    typeParameters: [

    ],
    returnType: "boolean",
    sourceFile: "common.node"
  },
  "toNumberNode": {
    name: "toNumberNode",
    parameters: [
      { name: "input", type: "unknown", isGeneric: false }
    ],
    typeParameters: [

    ],
    returnType: "number",
    sourceFile: "common.node"
  },
  "toStringNode": {
    name: "toStringNode",
    parameters: [
      { name: "input", type: "unknown", isGeneric: false }
    ],
    typeParameters: [

    ],
    returnType: "string",
    sourceFile: "common.node"
  },
};

// 获取所有节点定义
export function getAllNodeDefinitions(): NodeDefinition[] {
  return Object.values(nodeDefinitions);
}

// 通过名称获取节点定义
export function getNodeDefinition(name: string): NodeDefinition | undefined {
  return nodeDefinitions[name];
}

// 获取所有类型定义
export function getAllTypeDefinitions(): TypeDefinition[] {
  return Object.values(typeDefinitions);
}

// 通过名称获取类型定义
export function getTypeDefinition(name: string): TypeDefinition | undefined {
  return typeDefinitions[name];
}

// 获取类型及其所有依赖
export function getTypeWithDependencies(typeName: string): TypeDefinition[] {
  const result: TypeDefinition[] = [];
  const visited = new Set<string>();
  
  function collectDependencies(name: string) {
    if (visited.has(name) || !typeDefinitions[name]) return;
    
    visited.add(name);
    const typeDef = typeDefinitions[name];
    result.push(typeDef);
    
    for (const dep of typeDef.dependencies) {
      collectDependencies(dep);
    }
  }
  
  collectDependencies(typeName);
  return result;
}
