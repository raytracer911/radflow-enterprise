const fs = require('fs');

const files = [
  'c:/RADFLOW-ENTERPRISE/backend/src/go-live/go-live.controller.ts',
  'c:/RADFLOW-ENTERPRISE/backend/src/migration/migration.controller.ts',
  'c:/RADFLOW-ENTERPRISE/backend/src/router/router.controller.ts'
];

for (const file of files) {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/import { Roles } from '\.\.\/auth\/decorators\/roles\.decorator';/g, "import { RequirePermissions } from '../auth/decorators/permissions.decorator';");
    content = content.replace(/@Roles\(['"][^)]+['"]\)/g, "@RequirePermissions('config.edit')");
    fs.writeFileSync(file, content, 'utf8');
  }
}
