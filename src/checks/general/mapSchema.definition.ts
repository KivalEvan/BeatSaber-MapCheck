import { defineToggleCheck } from '../../types/checks/order';

export const mapSchemaDefinition = defineToggleCheck({
   id: 'mapSchema',
   category: 'general',
   title: 'Map data schema',
   description: 'Report schema errors found when Validate map data is enabled during loading.',
});
