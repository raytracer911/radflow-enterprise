const fs = require('fs');
const path = require('path');

function walk(dir) {
  fs.readdirSync(dir).forEach(f => {
    f = path.join(dir, f);
    if (fs.statSync(f).isDirectory()) walk(f);
    else if (f.endsWith('.controller.ts')) {
      let c = fs.readFileSync(f, 'utf8');
      
      // Calculate correct relative path
      const srcDir = path.normalize('c:/RADFLOW-ENTERPRISE/backend/src');
      const normalizedFilePath = path.normalize(f);
      const depth = normalizedFilePath.replace(srcDir, '').split(path.sep).length - 2;
      let relativePath = '';
      for (let i = 0; i < depth; i++) relativePath += '../';
      if (depth === 0) relativePath = './';
      
      c = c.replace(/import { RequirePermissions } from '.*auth\/decorators\/permissions\.decorator';/, `import { RequirePermissions } from '${relativePath}auth/decorators/permissions.decorator';`);
      fs.writeFileSync(f, c);
    }
  });
}
walk('c:/RADFLOW-ENTERPRISE/backend/src');
