import { compileSchema, encodeBinarySchema, parseSchema } from 'kiwi-schema';
import { figKiwiArchive } from './_currentLayoutFigFile';

const schema = parseSchema(`
  struct GUID { uint sessionID; uint localID; }
  struct Color { float r; float g; float b; float a; }
  enum NodeType { NONE = 0; VARIABLE = 28; VARIABLE_SET = 31; }
  enum VariableResolvedDataType { FLOAT = 1; COLOR = 4; }
  message AssetRef { string key = 1; }
  message VariableID { GUID guid = 1; AssetRef assetRef = 2; }
  message VariableSetID { GUID guid = 1; AssetRef assetRef = 2; }
  message VariableAnyValue { bool boolValue = 1; string textValue = 2; float floatValue = 3; VariableID alias = 4; Color colorValue = 5; }
  message VariableData { VariableAnyValue value = 1; }
  message VariableDataValuesEntry { GUID modeID = 1; VariableData variableData = 2; }
  message VariableDataValues { VariableDataValuesEntry[] entries = 1; }
  message VariableSetMode { GUID id = 1; string name = 2; string sortPosition = 3; }
  message NodeChange {
    GUID guid = 1; NodeType type = 2; string name = 3; string key = 4;
    VariableSetMode[] variableSetModes = 5; VariableSetID variableSetID = 6;
    VariableResolvedDataType variableResolvedType = 7; VariableDataValues variableDataValues = 8;
  }
  message Message { NodeChange[] nodeChanges = 1; }
`);
const fields = schema.definitions.find((d) => d.name === 'NodeChange')!.fields;
fields.forEach((field, index) => {
  field.value = [1, 4, 5, 319, 312, 313, 314, 315][index]!;
});
schema.definitions.find((d) => d.name === 'Message')!.fields[0]!.value = 4;

export function variableFigFile(): File {
  const guid = (localID: number) => ({ sessionID: 1, localID });
  const mode = (id: number, value: unknown) => ({
    modeID: guid(id),
    variableData: { value },
  });
  const nodes = [
    {
      type: 'VARIABLE_SET',
      guid: guid(1),
      key: 'brand-key',
      name: 'Brand',
      variableSetModes: [
        { id: guid(11), name: 'Dark', sortPosition: 'b' },
        { id: guid(10), name: 'Light', sortPosition: 'a' },
      ],
    },
    {
      type: 'VARIABLE',
      guid: guid(2),
      key: 'accent-key',
      name: 'UI/Accent',
      variableResolvedType: 'COLOR',
      variableSetID: { assetRef: { key: 'brand-key' } },
      variableDataValues: {
        entries: [
          mode(10, { colorValue: { r: 1, g: 0, b: 0, a: 0.5 } }),
          mode(11, { colorValue: { r: 0, g: 0, b: 1, a: 1 } }),
        ],
      },
    },
    {
      type: 'VARIABLE',
      guid: guid(3),
      name: 'Link',
      variableResolvedType: 'COLOR',
      variableSetID: { guid: guid(1) },
      variableDataValues: {
        entries: [
          mode(10, { alias: { assetRef: { key: 'accent-key' } } }),
          mode(11, { alias: { guid: guid(2) } }),
        ],
      },
    },
    {
      type: 'VARIABLE',
      guid: guid(4),
      name: 'Gap',
      variableResolvedType: 'FLOAT',
    },
  ];
  const data = compileSchema(schema).encodeMessage({ nodeChanges: nodes });
  return new File(
    [new Uint8Array(figKiwiArchive([encodeBinarySchema(schema), data]))],
    'Brand.fig',
  );
}
