/**
 * Nominet EPP Client
 * Handles secure TLS connections to Nominet's EPP server for domain operations
 */

import * as tls from 'tls';
import * as net from 'net';
import { parseStringPromise, Builder } from 'xml2js';
import type { EPPConfig, EPPResponse, EPPSession } from '@/types';

// EPP Namespaces
const NAMESPACES = {
  epp: 'urn:ietf:params:xml:ns:epp-1.0',
  domain: 'urn:ietf:params:xml:ns:domain-1.0',
  contact: 'urn:ietf:params:xml:ns:contact-1.0',
  host: 'urn:ietf:params:xml:ns:host-1.0',
  nomDomain: 'http://www.nominet.org.uk/epp/xml/domain-nom-ext-1.2',
  nomContact: 'http://www.nominet.org.uk/epp/xml/contact-nom-ext-1.0',
};

// Server configurations
export const EPP_SERVERS = {
  live: {
    host: 'epp.nominet.org.uk',
    port: 700,
  },
  testbed: {
    host: 'testbed-epp.nominet.org.uk',
    port: 700,
  },
};

export class NominetEPPClient {
  private config: EPPConfig;
  private socket: tls.TLSSocket | null = null;
  private session: EPPSession = {
    connected: false,
    loggedIn: false,
    lastActivity: new Date(),
  };
  private transactionCounter = 0;
  private responseBuffer = Buffer.alloc(0);
  private pendingResolvers: Map<string, (response: EPPResponse) => void> = new Map();

  constructor(config: EPPConfig) {
    this.config = config;
  }

  /**
   * Generate unique transaction ID
   */
  private generateTransactionId(): string {
    this.transactionCounter++;
    return `DC-${Date.now()}-${this.transactionCounter}`;
  }

  /**
   * Build EPP XML command
   */
  private buildXML(command: object): string {
    const builder = new Builder({
      xmldec: { version: '1.0', encoding: 'UTF-8', standalone: false },
      renderOpts: { pretty: false },
    });
    return builder.buildObject(command);
  }

  /**
   * Parse EPP response
   */
  private async parseResponse(xml: string): Promise<EPPResponse> {
    try {
      const result = await parseStringPromise(xml, { explicitArray: false });
      const response = result.epp?.response;
      
      if (!response) {
        return {
          code: '2400',
          message: 'Invalid response format',
          raw: xml,
        };
      }

      const resultNode = response.result;
      return {
        code: resultNode?.$?.code || '2400',
        message: resultNode?.msg || 'Unknown response',
        transactionId: response.trID?.svTRID,
        data: response.resData,
        raw: xml,
      };
    } catch (error) {
      return {
        code: '2400',
        message: `Parse error: ${error}`,
        raw: xml,
      };
    }
  }

  /**
   * Send EPP frame (with 4-byte length header)
   */
  private async sendFrame(xml: string): Promise<void> {
    if (!this.socket) {
      throw new Error('Not connected');
    }

    const xmlBuffer = Buffer.from(xml, 'utf8');
    const length = xmlBuffer.length + 4; // Include header in length
    const header = Buffer.alloc(4);
    header.writeUInt32BE(length, 0);

    return new Promise((resolve, reject) => {
      this.socket!.write(Buffer.concat([header, xmlBuffer]), (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /**
   * Read EPP frame from buffer
   */
  private readFrame(): string | null {
    if (this.responseBuffer.length < 4) return null;

    const length = this.responseBuffer.readUInt32BE(0);
    if (this.responseBuffer.length < length) return null;

    const frame = this.responseBuffer.subarray(4, length).toString('utf8');
    this.responseBuffer = this.responseBuffer.subarray(length);
    return frame;
  }

  /**
   * Connect to EPP server
   */
  async connect(): Promise<EPPResponse> {
    return new Promise((resolve, reject) => {
      const server = this.config.testbed ? EPP_SERVERS.testbed : EPP_SERVERS.live;

      const options: tls.ConnectionOptions = {
        host: this.config.host || server.host,
        port: this.config.port || server.port,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      };

      this.socket = tls.connect(options, () => {
        this.session.connected = true;
        this.session.lastActivity = new Date();
        console.log(`[EPP] Connected to ${options.host}:${options.port}`);
      });

      this.socket.on('data', async (data) => {
        this.responseBuffer = Buffer.concat([this.responseBuffer, data]);
        
        let frame: string | null;
        while ((frame = this.readFrame()) !== null) {
          const response = await this.parseResponse(frame);
          
          // Handle greeting (first message after connect)
          if (frame.includes('<greeting>')) {
            resolve(response);
          }
          
          // Handle command responses
          if (response.transactionId && this.pendingResolvers.has(response.transactionId)) {
            const resolver = this.pendingResolvers.get(response.transactionId)!;
            this.pendingResolvers.delete(response.transactionId);
            resolver(response);
          }
        }
      });

      this.socket.on('error', (err) => {
        console.error('[EPP] Socket error:', err);
        this.session.connected = false;
        reject(err);
      });

      this.socket.on('close', () => {
        console.log('[EPP] Connection closed');
        this.session.connected = false;
        this.session.loggedIn = false;
      });

      // Timeout after 30 seconds
      setTimeout(() => {
        if (!this.session.connected) {
          reject(new Error('Connection timeout'));
        }
      }, 30000);
    });
  }

  /**
   * Execute EPP command and wait for response
   */
  private async executeCommand(xml: string, transactionId: string): Promise<EPPResponse> {
    return new Promise(async (resolve, reject) => {
      this.pendingResolvers.set(transactionId, resolve);
      
      try {
        await this.sendFrame(xml);
        this.session.lastActivity = new Date();
      } catch (error) {
        this.pendingResolvers.delete(transactionId);
        reject(error);
      }

      // Timeout after 30 seconds
      setTimeout(() => {
        if (this.pendingResolvers.has(transactionId)) {
          this.pendingResolvers.delete(transactionId);
          reject(new Error('Command timeout'));
        }
      }, 30000);
    });
  }

  /**
   * Login to EPP server
   */
  async login(): Promise<EPPResponse> {
    const transactionId = this.generateTransactionId();
    
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <command>
    <login>
      <clID>${this.config.tag}</clID>
      <pw>${this.config.password}</pw>
      <options>
        <version>1.0</version>
        <lang>en</lang>
      </options>
      <svcs>
        <objURI>urn:ietf:params:xml:ns:domain-1.0</objURI>
        <objURI>urn:ietf:params:xml:ns:contact-1.0</objURI>
        <objURI>urn:ietf:params:xml:ns:host-1.0</objURI>
        <svcExtension>
          <extURI>http://www.nominet.org.uk/epp/xml/domain-nom-ext-1.2</extURI>
          <extURI>http://www.nominet.org.uk/epp/xml/contact-nom-ext-1.0</extURI>
        </svcExtension>
      </svcs>
    </login>
    <clTRID>${transactionId}</clTRID>
  </command>
</epp>`;

    const response = await this.executeCommand(xml, transactionId);
    
    if (response.code === '1000') {
      this.session.loggedIn = true;
      console.log('[EPP] Login successful');
    } else {
      console.error('[EPP] Login failed:', response.message);
    }

    return response;
  }

  /**
   * Check domain availability
   */
  async checkDomain(domain: string): Promise<{ available: boolean; dropTime?: string; response: EPPResponse }> {
    const transactionId = this.generateTransactionId();
    
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <command>
    <check>
      <domain:check xmlns:domain="urn:ietf:params:xml:ns:domain-1.0">
        <domain:name>${domain}</domain:name>
      </domain:check>
    </check>
    <clTRID>${transactionId}</clTRID>
  </command>
</epp>`;

    const response = await this.executeCommand(xml, transactionId);
    
    // Parse availability from response
    let available = false;
    let dropTime: string | undefined;
    
    if (response.raw) {
      available = response.raw.includes('avail="1"') || response.raw.includes('avail="true"');
      
      // Extract drop time if present
      const dropTimeMatch = response.raw.match(/<domain:dropTime>([^<]+)<\/domain:dropTime>/);
      if (dropTimeMatch) {
        dropTime = dropTimeMatch[1];
      }
    }

    return { available, dropTime, response };
  }

  /**
   * Create (register) a domain - THE CORE DROP CATCHING FUNCTION
   */
  async createDomain(
    domain: string, 
    registrantId: string,
    options: {
      period?: number;
      nameservers?: string[];
      authInfo?: string;
    } = {}
  ): Promise<EPPResponse> {
    const transactionId = this.generateTransactionId();
    const period = options.period || 2;
    const authInfo = options.authInfo || '';
    
    // Build nameserver XML if provided (note: faster without nameservers for drop catching)
    let nsXml = '';
    if (options.nameservers && options.nameservers.length > 0) {
      nsXml = `<domain:ns>${options.nameservers.map(ns => `<domain:hostObj>${ns}</domain:hostObj>`).join('')}</domain:ns>`;
    }

    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <command>
    <create>
      <domain:create xmlns:domain="urn:ietf:params:xml:ns:domain-1.0">
        <domain:name>${domain}</domain:name>
        <domain:period unit="y">${period}</domain:period>
        ${nsXml}
        <domain:registrant>${registrantId}</domain:registrant>
        <domain:authInfo>
          <domain:pw>${authInfo}</domain:pw>
        </domain:authInfo>
      </domain:create>
    </create>
    <clTRID>${transactionId}</clTRID>
  </command>
</epp>`;

    const startTime = Date.now();
    const response = await this.executeCommand(xml, transactionId);
    const latency = Date.now() - startTime;

    console.log(`[EPP] Create ${domain}: ${response.code} - ${response.message} (${latency}ms)`);
    
    return { ...response, data: { ...response.data, latencyMs: latency } };
  }

  /**
   * Fast create for drop catching - minimal XML, no nameservers
   */
  async fastCreate(domain: string, registrantId: string): Promise<EPPResponse> {
    return this.createDomain(domain, registrantId, {
      period: 2,
      nameservers: [], // No nameservers = faster
    });
  }

  /**
   * Get domain info
   */
  async infoDomain(domain: string): Promise<EPPResponse> {
    const transactionId = this.generateTransactionId();
    
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <command>
    <info>
      <domain:info xmlns:domain="urn:ietf:params:xml:ns:domain-1.0">
        <domain:name hosts="all">${domain}</domain:name>
      </domain:info>
    </info>
    <clTRID>${transactionId}</clTRID>
  </command>
</epp>`;

    return this.executeCommand(xml, transactionId);
  }

  /**
   * Logout from EPP server
   */
  async logout(): Promise<EPPResponse> {
    const transactionId = this.generateTransactionId();
    
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <command>
    <logout/>
    <clTRID>${transactionId}</clTRID>
  </command>
</epp>`;

    const response = await this.executeCommand(xml, transactionId);
    this.session.loggedIn = false;
    return response;
  }

  /**
   * Close connection
   */
  async disconnect(): Promise<void> {
    if (this.session.loggedIn) {
      await this.logout();
    }
    
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    
    this.session.connected = false;
  }

  /**
   * Check if connected and logged in
   */
  isReady(): boolean {
    return this.session.connected && this.session.loggedIn;
  }

  /**
   * Get session info
   */
  getSession(): EPPSession {
    return { ...this.session };
  }

  /**
   * Keep connection alive (send hello)
   */
  async keepAlive(): Promise<EPPResponse> {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<epp xmlns="urn:ietf:params:xml:ns:epp-1.0">
  <hello/>
</epp>`;

    await this.sendFrame(xml);
    this.session.lastActivity = new Date();
    
    return {
      code: '1000',
      message: 'Hello sent',
    };
  }
}

/**
 * EPP Response codes
 */
export const EPP_CODES = {
  SUCCESS: '1000',
  SUCCESS_PENDING: '1001',
  SUCCESS_NO_MESSAGES: '1300',
  SUCCESS_LOGOUT: '1500',
  
  // Error codes
  UNKNOWN_COMMAND: '2000',
  SYNTAX_ERROR: '2001',
  PARAMETER_ERROR: '2003',
  OBJECT_NOT_FOUND: '2303',
  OBJECT_EXISTS: '2302',
  AUTHORIZATION_ERROR: '2201',
  AUTHENTICATION_ERROR: '2200',
  
  isSuccess: (code: string) => code.startsWith('1'),
  isError: (code: string) => code.startsWith('2'),
};

export default NominetEPPClient;
