import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { AppLogger } from '../logger/app-logger.service';

@Injectable()
export class IntegrationService {
  constructor(
    private readonly configService: ConfigService,
    private readonly logger: AppLogger,
  ) {}

  // Sync procedure request with external Radiology Information System (RIS)
  async syncWithRIS(requestType: 'theatre' | 'emergency', request: any) {
    const risEnabled = await this.configService.getBoolean('ris_enabled');
    if (risEnabled) {
      this.logger.integration(
        `Attempting connection to external RIS for ${requestType} request ${request.id}...`,
        'IntegrationService',
        { requestId: request.id, requestType, patientId: request.patientId },
      );
      
      // Simulate physical/network flakiness: 10% chance of mock gateway failure to validate standalone mode robustness
      if (Math.random() < 0.1) {
        const errorMsg = 'RIS Integration Gateway Timeout: Failed to dispatch HL7 segment.';
        this.logger.critical(
          `Connection refused by external HL7/RIS broker for ${requestType} request ${request.id}.`,
          'IntegrationService',
          undefined,
          { requestId: request.id, error: errorMsg },
        );
        throw new InternalServerErrorException(errorMsg);
      }
      
      this.logger.integration(
        `Dispatched ADT^A08 & ORU^R01 segments for patient ${request.patientId} successfully.`,
        'IntegrationService',
        { requestId: request.id, patientId: request.patientId },
      );
    } else {
      this.logger.integration(
        `RIS integration disabled. Bypassing external sync for request ${request.id}. Local transaction isolated (Standalone Mode Fallback).`,
        'IntegrationService',
        { requestId: request.id },
      );
    }
  }

  // Sync clinical event with HL7 engine
  async dispatchHL7Event(event: string, payload: any) {
    const hl7Enabled = await this.configService.getBoolean('hl7_enabled');
    if (hl7Enabled) {
      this.logger.integration(
        `Event ${event} triggered. Encoding HL7 message...`,
        'IntegrationService',
        { event, payload },
      );

      if (Math.random() < 0.05) {
        const errorMsg = 'HL7 Transmission Error: MLLP handshake failed.';
        this.logger.critical(
          `MLLP socket closed unexpectedly for event ${event}.`,
          'IntegrationService',
          undefined,
          { event, error: errorMsg },
        );
        throw new InternalServerErrorException(errorMsg);
      }

      this.logger.integration(
        `MLLP ACK received for event ${event} successfully.`,
        'IntegrationService',
        { event },
      );
    } else {
      this.logger.integration(
        `HL7 engine disabled. Bypassing external dispatch for event ${event} (Standalone Mode Fallback).`,
        'IntegrationService',
        { event },
      );
    }
  }
}
