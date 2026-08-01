const fs = require('fs');
const path = require('path');

function inject(file, map) {
  let content = fs.readFileSync(file, 'utf8');
  let changed = false;
  
  if (!content.includes(`import { RequirePermissions }`)) {
    content = content.replace(/import { Controller,/, "import { Controller,\n  UseGuards,");
    content = content.replace(/import { Roles } from '..\/auth\/decorators\/roles.decorator';/, 
      "import { Roles } from '../auth/decorators/roles.decorator';\nimport { RequirePermissions } from '../auth/decorators/permissions.decorator';");
  }

  for (const [method, perm] of Object.entries(map)) {
    const regex = new RegExp(`(@(Get|Post|Put|Patch|Delete)\\(['"]?.*?['"]?\\)\\s*\\n\\s*@ApiOperation)`);
    // Need to match exactly the method decorator
    const specificRegex = new RegExp(`(@(Get|Post|Put|Patch|Delete)\\('${method}'\\)|@(Get|Post|Put|Patch|Delete)\\(\\)|\n\\s*@(Get|Post|Put|Patch|Delete)\\(['"]?${method}['"]?\\))\\s*\\n\\s*@ApiOperation`, 'g');
    
    // A better approach: Just find @ApiOperation and insert @RequirePermissions before the @Get/@Post if we know the line.
  }
}

// Instead of regex hacking, I'll use simple string replacements for specific files.
const carmFile = 'c:/RADFLOW-ENTERPRISE/backend/src/carm/carm.controller.ts';
let carm = fs.readFileSync(carmFile, 'utf8');
if (!carm.includes('@RequirePermissions(')) {
  carm = carm.replace(/@Post\(\)/, "@RequirePermissions('carm.create')\n  @Post()");
  carm = carm.replace(/@Patch\(':id\/assign'\)/, "@RequirePermissions('carm.edit')\n  @Patch(':id/assign')");
  carm = carm.replace(/@Post\(':id\/reminder'\)/, "@RequirePermissions('carm.edit')\n  @Post(':id/reminder')");
  carm = carm.replace(/@Patch\(':id\/complete'\)/, "@RequirePermissions('carm.edit')\n  @Patch(':id/complete')");
  fs.writeFileSync(carmFile, carm);
}

const auditFile = 'c:/RADFLOW-ENTERPRISE/backend/src/audit/audit.controller.ts';
if (fs.existsSync(auditFile)) {
  let audit = fs.readFileSync(auditFile, 'utf8');
  if (!audit.includes('@RequirePermissions(')) {
    if (!audit.includes('RequirePermissions')) {
      audit = audit.replace(/import { Roles }/, "import { RequirePermissions } from '../auth/decorators/permissions.decorator';\nimport { Roles }");
    }
    audit = audit.replace(/@Get\(\)/, "@RequirePermissions('audit.view')\n  @Get()");
    audit = audit.replace(/@Get\(':id'\)/, "@RequirePermissions('audit.view')\n  @Get(':id')");
    audit = audit.replace(/@Post\('export'\)/, "@RequirePermissions('audit.export')\n  @Post('export')");
    fs.writeFileSync(auditFile, audit);
  }
}

const healthFile = 'c:/RADFLOW-ENTERPRISE/backend/src/health/health.controller.ts';
if (fs.existsSync(healthFile)) {
  let health = fs.readFileSync(healthFile, 'utf8');
  if (!health.includes('@RequirePermissions(')) {
    if (!health.includes('RequirePermissions')) {
      health = health.replace(/import { Controller/, "import { RequirePermissions } from '../auth/decorators/permissions.decorator';\nimport { Controller");
    }
    health = health.replace(/@Get\(\)/, "@RequirePermissions('config.view')\n  @Get()");
    health = health.replace(/@Post\('maintenance'\)/, "@RequirePermissions('config.edit')\n  @Post('maintenance')");
    fs.writeFileSync(healthFile, health);
  }
}
