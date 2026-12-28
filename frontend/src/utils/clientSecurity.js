/**
 * Client Security & Telemetry Collector (Silent Background Enrollment Attestation)
 * Collects OS build, browser details, screen topology, hardware capabilities, timezone,
 * and network GeoIP indicators cleanly without blocking UI interaction.
 */

let cachedSecurityTelemetry = null;
let inFlightSecurityPromise = null;

export async function getHighEntropyOsMetadata() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  let osFamily = 'Unknown OS';
  let osVersion = 'Unknown Version';
  let architecture = 'x86_64';
  let bitness = '64';
  let platformVersion = '';
  let model = '';

  if (typeof navigator !== 'undefined' && navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
    try {
      const hints = await navigator.userAgentData.getHighEntropyValues([
        'platform',
        'platformVersion',
        'architecture',
        'bitness',
        'model',
        'uaFullVersion'
      ]);

      if (hints.platform) osFamily = hints.platform;
      if (hints.architecture) {
        architecture = (hints.architecture === 'x86' && hints.bitness === '64') ? 'x86_64' : hints.architecture;
      }
      if (hints.bitness) bitness = hints.bitness;
      if (hints.model) model = hints.model;

      if (hints.platformVersion) {
        platformVersion = hints.platformVersion;
        const major = parseInt(hints.platformVersion.split('.')[0], 10);
        if (hints.platform === 'Windows') {
          if (major >= 13) osVersion = `Windows 11 (Build ${hints.platformVersion})`;
          else if (major >= 1) osVersion = `Windows 10 (Build ${hints.platformVersion})`;
          else osVersion = `Windows (Build ${hints.platformVersion})`;
        } else if (hints.platform === 'macOS') {
          osVersion = `macOS (${hints.platformVersion})`;
        } else {
          osVersion = `${hints.platform} ${hints.platformVersion}`;
        }
      }
    } catch {}
  }

  if (osVersion === 'Unknown Version') {
    if (ua.includes('Win')) {
      osFamily = 'Windows';
      if (ua.includes('Windows NT 10.0')) osVersion = 'Windows 10 / 11';
      else if (ua.includes('Windows NT 6.3')) osVersion = 'Windows 8.1';
      else osVersion = 'Windows';
    } else if (ua.includes('Mac')) {
      osFamily = 'macOS';
      const macMatch = ua.match(/Mac OS X ([0-9_]+)/);
      osVersion = macMatch ? `macOS ${macMatch[1].replace(/_/g, '.')}` : 'macOS';
      if (ua.includes('ARM') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
        architecture = 'arm64';
      }
    } else if (ua.includes('Android')) {
      osFamily = 'Android';
      const androidMatch = ua.match(/Android ([0-9.]+)/);
      osVersion = androidMatch ? `Android ${androidMatch[1]}` : 'Android';
      architecture = 'arm64';
    } else if (ua.includes('Linux')) {
      osFamily = 'Linux';
      osVersion = 'Linux';
    }
  }

  let webglRenderer = 'Standard Graphics Adapter';
  let isVirtualMachineDetected = false;
  let vmIndicator = 'None';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (renderer) webglRenderer = String(renderer);
      const rLower = webglRenderer.toLowerCase();
      if (rLower.includes('vmware')) {
        isVirtualMachineDetected = true;
        vmIndicator = 'VMware Virtual GPU';
      } else if (rLower.includes('virtualbox') || rLower.includes('vbox')) {
        isVirtualMachineDetected = true;
        vmIndicator = 'VirtualBox Graphics';
      } else if (rLower.includes('qemu') || rLower.includes('virtio')) {
        isVirtualMachineDetected = true;
        vmIndicator = 'QEMU / KVM VirtIO';
      } else if (rLower.includes('llvmpipe') || rLower.includes('swiftshader')) {
        isVirtualMachineDetected = true;
        vmIndicator = `Software Renderer (${webglRenderer})`;
      }
    }
  } catch (_) {}

  return {
    osFamily,
    osVersion,
    platformVersion,
    architecture,
    bitness,
    model,
    webglRenderer,
    isVirtualMachineDetected,
    vmIndicator
  };
}

export async function getNetworkGeoTelemetry() {
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (!isHttps) {
    try {
      const geoRes = await fetch('http://ip-api.com/json/?fields=status,country,regionName,city,timezone,isp,org,as,proxy,hosting,query', {
        signal: AbortSignal.timeout(900)
      });
      if (geoRes.ok) {
        const data = await geoRes.json();
        if (data.status === 'success') {
          return {
            publicIp: data.query || 'Unknown',
            country: data.country || 'Unknown',
            region: data.regionName || 'Unknown',
            city: data.city || 'Unknown',
            timezone: data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
            isp: data.isp || 'Unknown',
            organization: data.org || 'Unknown',
            asNumber: data.as || 'N/A',
            isProxyOrVpn: Boolean(data.proxy),
            isDatacenterHosting: Boolean(data.hosting),
            resolvedAt: new Date().toISOString()
          };
        }
      }
    } catch {}
  }

  try {
    const ipRes = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(900) });
    if (ipRes.ok) {
      const ipData = await ipRes.json();
      return {
        publicIp: ipData.ip || 'Unknown',
        country: 'Resolved Direct',
        region: '',
        city: '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        isp: 'Direct Provider',
        organization: '',
        asNumber: 'N/A',
        isProxyOrVpn: false,
        isDatacenterHosting: false,
        resolvedAt: new Date().toISOString()
      };
    }
  } catch (_) {}

  return {
    publicIp: 'Server-Attested Only',
    country: 'Unknown',
    region: '',
    city: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    isp: 'Unknown',
    organization: '',
    asNumber: 'N/A',
    isProxyOrVpn: false,
    isDatacenterHosting: false,
    resolvedAt: new Date().toISOString()
  };
}

export async function extractComprehensiveClientSecurity(forceRefresh = false) {
  if (!forceRefresh && cachedSecurityTelemetry) return cachedSecurityTelemetry;
  if (!forceRefresh && inFlightSecurityPromise) return inFlightSecurityPromise;

  inFlightSecurityPromise = (async () => {
    try {
      const [osDetails, network] = await Promise.all([
        getHighEntropyOsMetadata(),
        getNetworkGeoTelemetry()
      ]);

      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
      let browserName = 'Browser';
      let browserVersion = '';
      if (ua.includes('Edg/')) {
        browserName = 'Microsoft Edge';
        browserVersion = ua.match(/Edg\/([0-9.]+)/)?.[1] || '';
      } else if (ua.includes('Chrome/')) {
        browserName = 'Google Chrome';
        browserVersion = ua.match(/Chrome\/([0-9.]+)/)?.[1] || '';
      } else if (ua.includes('Firefox/')) {
        browserName = 'Mozilla Firefox';
        browserVersion = ua.match(/Firefox\/([0-9.]+)/)?.[1] || '';
      } else if (ua.includes('Safari/') && !ua.includes('Chrome/')) {
        browserName = 'Apple Safari';
        browserVersion = ua.match(/Version\/([0-9.]+)/)?.[1] || '';
      }

      const isExtended = !!(typeof window !== 'undefined' && window.screen && (window.screen.isExtended || window.screenLeft < 0 || window.screenTop < 0));

      const result = {
        ip: network.publicIp,
        userAgent: ua,
        operatingSystem: osDetails.osVersion || osDetails.osFamily,
        osDetails,
        network,
        browser: browserName,
        browserDetails: {
          name: browserName,
          version: browserVersion,
          language: navigator.language || 'en-US',
          cookieEnabled: Boolean(navigator.cookieEnabled),
          pdfViewerEnabled: Boolean(navigator.pdfViewerEnabled)
        },
        screenResolution: `${window.screen?.width || 1920} x ${window.screen?.height || 1080} px`,
        windowResolution: `${window.innerWidth || 1280} x ${window.innerHeight || 720} px`,
        colorDepth: window.screen?.colorDepth || 24,
        pixelRatio: window.devicePixelRatio || 1,
        hardwareConcurrency: navigator.hardwareConcurrency || 'N/A',
        deviceMemoryGB: navigator.deviceMemory || 'N/A',
        isExtendedDisplay: isExtended,
        webglRenderer: osDetails.webglRenderer,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        capturedAt: new Date().toISOString()
      };

      cachedSecurityTelemetry = result;
      return result;
    } catch {
      return {
        ip: 'Server-Attested Only',
        operatingSystem: 'Unknown',
        browser: 'Unknown',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        capturedAt: new Date().toISOString()
      };
    } finally {
      inFlightSecurityPromise = null;
    }
  })();

  return inFlightSecurityPromise;
}
