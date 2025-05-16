import {
  Project,
  SyntaxKind,
  Node,
  ExportDeclaration,
  TypeAliasDeclaration,
  InterfaceDeclaration,
  SourceFile,
} from "ts-morph";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// 获取当前文件的目录路径
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ParameterInfo {
  name: string;
  type: string;
  isGeneric: boolean;
}

interface TypeParameterInfo {
  name: string;
  constraint?: string;
  default?: string;
}

interface TypeDefinition {
  name: string;
  definition: string;
  sourceFile: string;
  dependencies: string[];
}

interface NodeFunctionInfo {
  functionName: string;
  parameters: ParameterInfo[];
  typeParameters: TypeParameterInfo[];
  returnType: string;
  description?: string;
  sourceFile: string;
  usedTypes: Set<string>; // 添加使用的类型集合
}

// 存储所有收集到的类型定义
const collectedTypeDefinitions = new Map<string, TypeDefinition>();
// 存储使用到的类型名称
const usedTypeNames = new Set<string>();

async function main() {
  // 初始化项目
  const project = new Project({
    tsConfigFilePath: path.join(__dirname, "../tsconfig.json"),
  });

  const indexFilePath = path.join(__dirname, "../nodes/index.ts");
  const indexFile = project.addSourceFileAtPath(indexFilePath);

  // 收集所有导出
  const exportedNodes: NodeFunctionInfo[] = [];

  // 处理导出声明
  const exportDeclarations = indexFile.getExportDeclarations();

  // 源文件与其中的类型定义映射
  const sourceFileTypesMap = new Map<
    string,
    Map<string, TypeAliasDeclaration | InterfaceDeclaration>
  >();

  for (const exportDecl of exportDeclarations) {
    const namedExports = exportDecl.getNamedExports();
    const moduleSpecifier = exportDecl.getModuleSpecifierValue();

    if (!moduleSpecifier) continue;

    // 构建完整的文件路径
    const sourceFilePath = path.resolve(
      path.dirname(indexFilePath),
      `${moduleSpecifier}.ts`
    );

    // 添加并处理导出的源文件
    const sourceFile = project.addSourceFileAtPath(sourceFilePath);

    // 缓存源文件中的所有类型定义以备后用
    if (!sourceFileTypesMap.has(sourceFilePath)) {
      const typesMap = new Map<
        string,
        TypeAliasDeclaration | InterfaceDeclaration
      >();

      // 缓存类型别名
      sourceFile.getTypeAliases().forEach((typeAlias) => {
        typesMap.set(typeAlias.getName(), typeAlias);
      });

      // 缓存接口
      sourceFile.getInterfaces().forEach((iface) => {
        typesMap.set(iface.getName(), iface);
      });

      sourceFileTypesMap.set(sourceFilePath, typesMap);
    }

    for (const namedExport of namedExports) {
      const exportName = namedExport.getName();

      // 查找对应的函数声明
      const functionDecl = sourceFile.getFunction(exportName);

      if (functionDecl) {
        // 为当前函数创建使用的类型集合
        const usedTypes = new Set<string>();

        // 获取泛型类型参数
        const typeParameters = functionDecl
          .getTypeParameters()
          .map((typeParam) => {
            const name = typeParam.getName();
            const constraint = typeParam.getConstraint()?.getText();
            const defaultType = typeParam.getDefault()?.getText();

            // 收集约束和默认值中使用的类型
            if (constraint) {
              extractTypeNames(constraint).forEach((typeName) =>
                usedTypes.add(typeName)
              );
            }
            if (defaultType) {
              extractTypeNames(defaultType).forEach((typeName) =>
                usedTypes.add(typeName)
              );
            }

            return {
              name,
              constraint,
              default: defaultType,
            };
          });

        // 获取函数参数
        const parameters = functionDecl.getParameters().map((param) => {
          const paramName = param.getName();
          const paramType = param.getType().getText();

          // 收集参数类型中使用的类型
          extractTypeNames(paramType).forEach((typeName) =>
            usedTypes.add(typeName)
          );

          // 检查参数类型是否为泛型
          const isGeneric = typeParameters.some((tp) =>
            paramType.includes(tp.name)
          );

          return {
            name: paramName,
            type: paramType,
            isGeneric,
          };
        });

        // 获取返回类型
        const returnType = functionDecl.getReturnType().getText();

        // 收集返回类型中使用的类型
        extractTypeNames(returnType).forEach((typeName) =>
          usedTypes.add(typeName)
        );

        // 获取函数描述（如果有JSDoc注释）
        const jsDocs = functionDecl.getJsDocs();
        let description: string | undefined;
        if (jsDocs.length > 0) {
          description = jsDocs[0].getDescription().trim();
        }

        exportedNodes.push({
          functionName: exportName,
          parameters,
          typeParameters,
          returnType,
          description,
          sourceFile: moduleSpecifier.replace(/^\.\//, ""), // 移除开头的 ./
          usedTypes,
        });

        // 将使用的类型添加到全局集合
        usedTypes.forEach((type) => usedTypeNames.add(type));
      }
    }
  }

  // 收集使用到的类型定义及其依赖
  const typesToCollect = new Set<string>(usedTypeNames);
  const collected = new Set<string>();

  // 循环收集类型及其依赖，直到没有新的类型需要收集
  while (typesToCollect.size > 0) {
    // 获取当前需要收集的类型
    const currentType = Array.from(typesToCollect)[0];
    typesToCollect.delete(currentType);

    if (collected.has(currentType)) continue;
    collected.add(currentType);

    // 在所有源文件中查找类型定义
    for (const [sourceFilePath, typesMap] of sourceFileTypesMap.entries()) {
      const typeDecl = typesMap.get(currentType);

      if (typeDecl) {
        let typeText = "";

        if ("getTypeNode" in typeDecl) {
          // 类型别名
          const typeNode = typeDecl.getTypeNode();
          typeText = typeNode ? typeNode.getText() : "";

          // 构建完整的类型定义
          const typeParams = typeDecl
            .getTypeParameters()
            .map((tp) => tp.getText())
            .join(", ");
          const typeParamsText = typeParams ? `<${typeParams}>` : "";
          const definition = `type ${currentType}${typeParamsText} = ${typeText};`;

          // 提取依赖的类型名称
          const dependencies = extractTypeNames(typeText);

          // 将依赖的类型添加到需要收集的集合
          dependencies.forEach((dep) => {
            if (!collected.has(dep)) {
              typesToCollect.add(dep);
            }
          });

          // 收集类型定义
          collectedTypeDefinitions.set(currentType, {
            name: currentType,
            definition,
            sourceFile: path
              .relative(path.join(__dirname, "../"), sourceFilePath)
              .replace(/\\/g, "/"),
            dependencies: Array.from(dependencies),
          });
        } else {
          // 接口定义
          const fullText = typeDecl.getText();

          // 提取依赖的类型名称
          const dependencies = extractTypeNames(fullText);

          // 将依赖的类型添加到需要收集的集合
          dependencies.forEach((dep) => {
            if (!collected.has(dep)) {
              typesToCollect.add(dep);
            }
          });

          // 收集接口定义
          collectedTypeDefinitions.set(currentType, {
            name: currentType,
            definition: fullText,
            sourceFile: path
              .relative(path.join(__dirname, "../"), sourceFilePath)
              .replace(/\\/g, "/"),
            dependencies: Array.from(dependencies),
          });
        }

        break; // 找到类型定义后退出循环
      }
    }
  }

  // 生成TypeScript文件
  const outputDir = path.join(__dirname, "../app/generated");
  const outputPath = path.join(outputDir, "nodes.ts");

  // 确保目录存在
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 生成TypeScript内容
  const tsContent = generateTypeScriptContent(exportedNodes);

  fs.writeFileSync(outputPath, tsContent);

  console.log(`节点信息已生成到: ${outputPath}`);
  console.log(`共处理 ${exportedNodes.length} 个节点函数`);
  console.log(`共收集 ${collectedTypeDefinitions.size} 个使用到的类型定义`);
}

/**
 * 从类型文本中提取类型名称
 */
function extractTypeNames(typeText: string): Set<string> {
  // 提取大写字母开头的单词作为可能的类型名称
  const matches = typeText.match(/\b[A-Z][a-zA-Z0-9]*\b/g) || [];

  // 排除JavaScript内置类型
  const builtInTypes = new Set([
    "String",
    "Number",
    "Boolean",
    "Object",
    "Array",
    "Function",
    "Date",
    "RegExp",
    "Error",
    "Map",
    "Set",
    "Promise",
    "Proxy",
  ]);

  return new Set(matches.filter((name) => !builtInTypes.has(name)));
}

/**
 * 生成TypeScript文件内容
 */
function generateTypeScriptContent(nodes: NodeFunctionInfo[]): string {
  let content = `// 自动生成的节点定义文件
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
`;

  // 添加收集到的类型定义
  for (const [name, typeDef] of collectedTypeDefinitions.entries()) {
    content += `  "${name}": {
    name: "${name}",
    definition: ${JSON.stringify(typeDef.definition)},
    sourceFile: "${typeDef.sourceFile}",
    dependencies: ${JSON.stringify(typeDef.dependencies)}
  },
`;
  }

  content += `};

export const nodeDefinitions: Record<string, NodeDefinition> = {
`;

  // 添加每个节点的定义
  for (const node of nodes) {
    content += `  "${node.functionName}": {
    name: "${node.functionName}",
    parameters: [
${node.parameters
  .map(
    (param) =>
      `      { name: "${param.name}", type: ${JSON.stringify(
        param.type
      )}, isGeneric: ${param.isGeneric} }`
  )
  .join(",\n")}
    ],
    typeParameters: [
${node.typeParameters
  .map((tp) => {
    let tpStr = `      { name: "${tp.name}"`;
    if (tp.constraint)
      tpStr += `, constraint: ${JSON.stringify(tp.constraint)}`;
    if (tp.default) tpStr += `, default: ${JSON.stringify(tp.default)}`;
    tpStr += ` }`;
    return tpStr;
  })
  .join(",\n")}
    ],
    returnType: ${JSON.stringify(node.returnType)},
${
  node.description
    ? `    description: ${JSON.stringify(node.description)},\n`
    : ""
}    sourceFile: "${node.sourceFile}"
  },
`;
  }

  content += `};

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
`;

  return content;
}

main();
