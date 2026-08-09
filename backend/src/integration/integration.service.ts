import { Injectable } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { AppLogger } from '../logger/app-logger.service';

/**
 * Outbound integration dispatch (RadFlow -> external RIS / HL7 engine).
 *
 * There is currently no outbound connector wired up: no MLLP client, no REST
 * client, no vendor interface. Until an adapter is configured (Stage 3 of the
 * RIS integration work), these methods record intent and report honestly that
 * dispatch is not configured — they no longer claim messages were delivered.
 *
 * Contract: these methods NEVER throw. Outbound integration is a side channel;
 * a broken or unconfigured RIS link must never fail a clinical operation such
 * as creating an emergency or theatre request.
 */
@Injectable()
export class IntegrationService {
  constructor(
    private readonly configService: ConfigService,
    private readonly logger: AppLogger,
  ) {}

  /** True once a real outbound connector has been configured (Stage 3). */
  private isOutboundConnectorConfigured(): boolean {
    return false;
  }

  async syncWithRIS(requestType: 'theatre' | 'emergency', request: any) {
    try {
      const risEnabled = await this.configService.getBoolean('ris_enabled');

      if (!risEnabled) {
        this.logger.integration(
          `RIS integration disabled. Bypassing external sync for request ${request?.id}. Local transaction isolated (Standalone Mode Fallback).`,
          'IntegrationService',
          { requestId: request?.id },
        );
        return;
      }

      if (!this.isOutboundConnectorConfigured()) {
        this.logger.warn(
          `RIS integration is enabled but no outbound connector is configured. ` +
            `Nothing was dispatched for ${requestType} request ${request?.id}.`,
          'IntegrationService',
        );
        return;
      }

      // Stage 3: hand off to the configured outbound adapter here.
    } catch (err: any) {
      // Never surface integration problems to the clinical caller.
      this.logger.critical(
        `Outbound RIS sync failed for ${requestType} request ${request?.id}: ${err?.message || err}`,
        'IntegrationService',
        undefined,
        { requestId: request?.id, requestType },
      );
    }
  }

  async dispatchHL7Event(event: string, payload: any) {
    try {
      const hl7Enabled = await this.configService.getBoolean('hl7_enabled');

      if (!hl7Enabled) {
        this.logger.integration(
          `HL7 engine disabled. Bypassing external dispatch for event ${event} (Standalone Mode Fallback).`,
          'IntegrationService',
          { event },
        );
        return;
      }

      if (!this.isOutboundConnectorConfigured()) {
        this.logger.warn(
          `HL7 dispatch is enabled but no outbound connector is configured. ` +
            `Event ${event} was not transmitted.`,
          'IntegrationService',
        );
        return;
      }

      // Stage 3: encode and transmit via the configured outbound adapter here.
    } catch (err: any) {
      this.logger.critical(
        `Outbound HL7 dispatch failed for event ${event}: ${err?.message || err}`,
        'IntegrationService',
        undefined,
        { event, payload },
      );
    }
  }
}
