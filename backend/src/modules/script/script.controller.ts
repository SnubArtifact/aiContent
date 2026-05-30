import { Controller, Post, Get, Param, Query, Body } from '@nestjs/common';
import { ScriptService } from './script.service';

@Controller('api/scripts')
export class ScriptController {
  constructor(private scriptService: ScriptService) {}

  @Post('generate')
  async generateScript(@Body() request: any) {
    return this.scriptService.generateScript(request);
  }

  @Get(':scriptId')
  async getScript(@Param('scriptId') scriptId: string) {
    return this.scriptService.getScript(scriptId);
  }

  @Get()
  async listScripts(@Query('niche') niche?: string) {
    return this.scriptService.listScripts(niche);
  }

  @Post(':scriptId/veo-prompts')
  async generateVeoPrompts(@Param('scriptId') scriptId: string) {
    return this.scriptService.generateVeoPrompts(scriptId);
  }
}
