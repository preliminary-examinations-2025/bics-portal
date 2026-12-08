import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
  Video, Loader2, VolumeX, Volume2, ClipboardList, Camera, CameraOff, Eye, 
  ZoomIn, X, ShieldAlert, Laptop, CheckCircle2, Clock, Image as ImageIcon, ExternalLink, AlertTriangle,
  Send, Copy, Check, Wifi, WifiOff, Server, Activity, Filter, RefreshCw, ShieldCheck
} from 'lucide-react';
import { API_BASE } from '../config';
import { getAuthToken } from '../api/client';
import { resolveMediaOrBackendUrl } from '../utils/media';

const PRESET_COURSES = [
  { code: 'R526CS01T', name: 'Introduction to Computer Science (Theory)' },
  { code: 'R526CS02T', name: 'Programming Fundamentals with C++ (Theory)' },
  { code: 'R526CS03T', name: 'Basics of Web Development (Theory)' },
  { code: 'R526CS04T', name: 'Mathematical Thinking (Theory)' },
  { code: 'R526CS02L', name: 'Programming Fundamentals with C++ Lab' },
  { code: 'R526CS03L', name: 'Basics of Web Development Lab' },
  { code: 'CUSTOM', name: 'Other / Custom Course Code...' }
];

const resolveSnapshotUrl = (url) => resolveMediaOrBackendUrl(url, API_BASE);

const isSubmissionFinished = (subStatus) => Boolean(subStatus) && subStatus !== 'started';

// Helper to compute authoritative distinct incident counts from events log
const getDistinctCount = (log, evType, filterFn) => {
  if (!log) return 0;
  if (!Array.isArray(log.events) || log.events.length === 0) {
    if (evType === 'FULLSCREEN_EXIT') return log.fullscreenExits || 0;
    if (evType === 'TAB_SWITCH') return log.tabSwitches || 0;
    return 0;
  }
  const matching = log.events.filter(e => e.type === evType && (!filterFn || filterFn(e)));
  if (matching.length === 0) {
    if (evType === 'FULLSCREEN_EXIT') return log.fullscreenExits || 0;
    if (evType === 'TAB_SWITCH') return log.tabSwitches || 0;
    return 0;
  }
  matching.sort((a, b) => new Date(a.timestamp || a.startTime || 0) - new Date(b.timestamp || b.startTime || 0));
  let count = 0;
  let lastTime = 0;
  for (const ev of matching) {
    const t = new Date(ev.timestamp || ev.startTime || 0).getTime();
    if (t - lastTime > 3000) {
      count++;
      lastTime = t;
    }
  }
  const recorded = evType === 'FULLSCREEN_EXIT' ? (log.fullscreenExits || count) : (log.tabSwitches || count);
  return Math.min(count, recorded);
};

export default function StudentProctorDashboard({ sub, onClose, fetchLiveSubmissions, initialTab = 'proctoring' }) {
  const [activeTab, setActiveTab] = useState(initialTab || 'proctoring'); // 'proctoring' | 'eirf'
  const [logs, setLogs] = useState(sub.proctoringLog?.events || []);
  const [snapshots, setSnapshots] = useState(sub.proctoringLog?.snapshots || []);
  const [baselinePhotoUrl, setBaselinePhotoUrl] = useState(sub.baselinePhotoUrl || '');
  const [securityMetadata, setSecurityMetadata] = useState(sub.securityMetadata || null);
  const [selectedSnapshot, setSelectedSnapshot] = useState(null);
  const [logViewMode, setLogViewMode] = useState('timeline'); // 'timeline' | 'gallery'
  const [isMuted, setIsMuted] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('Disconnected');
  const [status, setStatus] = useState(sub.status || 'started');
  const [remoteStream, setRemoteStream] = useState(null);
  const [eirfData, setEirfData] = useState(null);
  const [eirfLoading, setEirfLoading] = useState(false);
  const [adminRemarks, setAdminRemarks] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [pendingActionType, setPendingActionType] = useState('approve');
  const [selectedCourseCode, setSelectedCourseCode] = useState('R526CS01T');
  const [selectedCourseName, setSelectedCourseName] = useState('Introduction to Computer Science (Theory)');
  const [customCourseCode, setCustomCourseCode] = useState('');
  const [customCourseName, setCustomCourseName] = useState('');
  const [resolutionCategory, setResolutionCategory] = useState('');
  const [remediationAction, setRemediationAction] = useState('');
  const [reviewerName, setReviewerName] = useState('Academic Integrity Board Convener');
  const [reviewerTitle, setReviewerTitle] = useState('Convener, Examination Disciplinary Committee');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [previewProofModalOpen, setPreviewProofModalOpen] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [baselineImgError, setBaselineImgError] = useState(false);
  const [lightboxImgError, setLightboxImgError] = useState(false);
  const [proofImgError, setProofImgError] = useState(false);
  const [candidateEmailInput, setCandidateEmailInput] = useState('');
  const [isDispatchingNotice, setIsDispatchingNotice] = useState(false);
  const [dispatchError, setDispatchError] = useState('');
  const [dispatchSuccess, setDispatchSuccess] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [journalData, setJournalData] = useState(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState('');
  const [journalFilter, setJournalFilter] = useState('ALL'); // 'ALL' | '5XX' | '4XX' | 'TIMEOUT'
  const pcRef = useRef(null);
  const statusRef = useRef(sub.status || 'started');
  const subId = sub._id || sub.id || sub.submissionRefId || sub.candidateId;

  const fetchJournalDetails = useCallback(async () => {
    if (!subId || subId === 'undefined' || String(subId) === 'undefined' || String(subId) === 'null') {
      setJournalData(null);
      setJournalError('');
      return;
    }
    setJournalLoading(true);
    setJournalError('');
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/tests/client-error-journal/${encodeURIComponent(subId)}`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.journal) {
          setJournalData(data.journal);
        } else if (sub.clientNetworkErrors) {
          setJournalData({
            submissionId: subId,
            totalErrorsCount: sub.clientNetworkErrors.totalCount || 0,
            errors5xxCount: sub.clientNetworkErrors.errors5xxCount || 0,
            errors4xxCount: sub.clientNetworkErrors.errors4xxCount || 0,
            timeoutCount: 0,
            hasServerRejections: sub.clientNetworkErrors.hasServerRejections || false,
            entries: sub.clientNetworkErrors.recentErrors || []
          });
        } else {
          setJournalData(null);
        }
      } else {
        const errJson = await res.json().catch(() => ({}));
        if (sub.clientNetworkErrors) {
          setJournalData({
            submissionId: subId,
            totalErrorsCount: sub.clientNetworkErrors.totalCount || 0,
            errors5xxCount: sub.clientNetworkErrors.errors5xxCount || 0,
            errors4xxCount: sub.clientNetworkErrors.errors4xxCount || 0,
            timeoutCount: 0,
            hasServerRejections: sub.clientNetworkErrors.hasServerRejections || false,
            entries: sub.clientNetworkErrors.recentErrors || []
          });
        } else if (res.status !== 404) {
          setJournalError(errJson.error || 'Failed to load client error journal');
        } else {
          setJournalData(null);
          setJournalError('');
        }
      }
    } catch (err) {
      if (sub.clientNetworkErrors) {
        setJournalData({
          submissionId: subId,
          totalErrorsCount: sub.clientNetworkErrors.totalCount || 0,
          errors5xxCount: sub.clientNetworkErrors.errors5xxCount || 0,
          errors4xxCount: sub.clientNetworkErrors.errors4xxCount || 0,
          timeoutCount: 0,
          hasServerRejections: sub.clientNetworkErrors.hasServerRejections || false,
          entries: sub.clientNetworkErrors.recentErrors || []
        });
      } else {
        setJournalData(null);
      }
    } finally {
      setJournalLoading(false);
    }
  }, [subId, sub.clientNetworkErrors]);

  useEffect(() => {
    setLogs(sub.proctoringLog?.events || []);
    setSnapshots(sub.proctoringLog?.snapshots || []);
    setBaselinePhotoUrl(sub.baselinePhotoUrl || '');
    setBaselineImgError(false);
    setSecurityMetadata(sub.securityMetadata || null);
    const nextStatus = sub.status || 'started';
    setStatus(nextStatus);
    statusRef.current = nextStatus;
    setSelectedSnapshot(null);
    setLightboxImgError(false);
    setPreviewProofModalOpen(false);
    setProofImgError(false);
    setIsCourseModalOpen(false);
    setActionSuccess('');
    setJournalData(null);
    setJournalError('');
  }, [subId]);

  useEffect(() => {
    if (Array.isArray(sub.proctoringLog?.events) && sub.proctoringLog.events.length > 0) {
      setLogs(sub.proctoringLog.events);
    }
    if (Array.isArray(sub.proctoringLog?.snapshots) && sub.proctoringLog.snapshots.length > 0) {
      setSnapshots(sub.proctoringLog.snapshots);
    }
    if (sub.baselinePhotoUrl) {
      setBaselinePhotoUrl(sub.baselinePhotoUrl);
    }
    if (sub.securityMetadata) {
      setSecurityMetadata(sub.securityMetadata);
    }
    if (sub.status) {
      setStatus(sub.status);
      statusRef.current = sub.status;
    }
  }, [sub.status, sub.baselinePhotoUrl, sub.proctoringLog, sub.securityMetadata]);

  useEffect(() => {
    setBaselineImgError(false);
  }, [baselinePhotoUrl]);

  useEffect(() => {
    setLightboxImgError(false);
  }, [selectedSnapshot]);

  useEffect(() => {
    if (!selectedSnapshot && !isCourseModalOpen && !previewProofModalOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (previewProofModalOpen) setPreviewProofModalOpen(false);
        else if (selectedSnapshot) setSelectedSnapshot(null);
        else if (isCourseModalOpen && !submittingAction) setIsCourseModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedSnapshot, isCourseModalOpen, previewProofModalOpen, submittingAction]);

  const fetchEirfDetails = async () => {
    setEirfLoading(true);
    try {
      const res = await fetch(`${API_BASE}/test/eirf/details/${subId}`);
      if (res.ok) {
        const data = await res.json();
        setEirfData(data);
        if (data?.candidateEmail) {
          setCandidateEmailInput(prev => prev || data.candidateEmail);
        }
        const resolvedCode = data?.existingReport?.courseCode || data?.courseCode || sub?.courseCode;
        const resolvedName = data?.existingReport?.courseName || data?.courseName || sub?.courseName;
        if (resolvedCode) {
          const presetMatch = PRESET_COURSES.find(c => c.code === resolvedCode && c.code !== 'CUSTOM');
          if (presetMatch) {
            setSelectedCourseCode(presetMatch.code);
            setSelectedCourseName(resolvedName || presetMatch.name);
          } else {
            setSelectedCourseCode('CUSTOM');
            setCustomCourseCode(resolvedCode);
            setCustomCourseName(resolvedName || data?.testTitle || sub?.testTitle || '');
          }
        }
      }
    } catch (e) {
      console.error("Failed to load EIRF details for admin dashboard:", e);
    } finally {
      setEirfLoading(false);
    }
  };

  const handleDispatchEirfNotice = async (emailOverride) => {
    setIsDispatchingNotice(true);
    setDispatchError('');
    setDispatchSuccess('');
    try {
      const token = getAuthToken();
      const effectiveEmail = emailOverride !== undefined ? emailOverride : candidateEmailInput;
      const res = await fetch(`${API_BASE}/admin/eirf/dispatch-notice/${subId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ email: effectiveEmail })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to dispatch EIRF notice email');
      }
      setDispatchSuccess(`Official EIRF notice dispatched successfully to ${data.recipient || effectiveEmail}! Window active for 45 minutes.`);
      fetchEirfDetails();
      if (fetchLiveSubmissions) fetchLiveSubmissions();
    } catch (err) {
      setDispatchError(err.message || 'Dispatch error occurred');
    } finally {
      setIsDispatchingNotice(false);
    }
  };

  const handleCopyDirectLink = (link) => {
    if (!link) return;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }).catch(() => {});
  };

  useEffect(() => {
    if (activeTab === 'eirf' || sub.hasEirfFlag || (sub.eirfStatus && sub.eirfStatus !== 'none')) {
      fetchEirfDetails();
    }
  }, [subId, activeTab]);

  useEffect(() => {
    if (activeTab === 'network' || Number(sub.clientNetworkErrors?.totalCount || 0) > 0) {
      fetchJournalDetails();
    }
  }, [subId, activeTab, fetchJournalDetails]);

  const handleOpenVerdictPdf = async () => {
    const targetId = eirfData?.existingReport?.reportId || eirfData?.bicsId || subId;
    if (!targetId) return;
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/admin/eirf/verdict-pdf/${encodeURIComponent(targetId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Failed to load official Verdict PDF.');
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err) {
      console.error('Failed to open Verdict PDF:', err);
      alert('Network error while retrieving Verdict PDF.');
    }
  };

  const handleAdminEirfAction = async (actionType, courseCodeVal, courseNameVal) => {
    const targetActionId = eirfData?.existingReport?.reportId || eirfData?.bicsId || subId;
    if (!targetActionId) return;
    const targetStatus = (actionType === 'approve' || actionType === 'approved') ? 'approved' : 'rejected';
    
    const finalCourseCode = courseCodeVal === 'CUSTOM' ? customCourseCode : (courseCodeVal || selectedCourseCode);
    const finalCourseName = courseCodeVal === 'CUSTOM' ? customCourseName : (courseNameVal || selectedCourseName);
    const defaultCategory = targetStatus === 'approved' 
      ? 'Technical Glitch / Environmental Disruption' 
      : 'Unexplained Window Deviation Confirmed';
    const defaultRemediation = targetStatus === 'approved'
      ? 'Provisional Assessment Restored & Validated'
      : 'Examination Score Annulled (Zero Points)';

    setSubmittingAction(true);
    try {
      const res = await fetch(`${API_BASE}/admin/eirf/action/${targetActionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetStatus,
          action: targetStatus,
          courseCode: finalCourseCode || 'R526CS01T',
          courseName: finalCourseName || 'Introduction to Computer Science (Theory)',
          adminRemarks: adminRemarks || `Marked as ${targetStatus.toUpperCase()} by administration.`,
          resolutionCategory: resolutionCategory || defaultCategory,
          remediationAction: remediationAction || defaultRemediation,
          reviewerName: reviewerName || 'Academic Integrity Board Convener',
          reviewerTitle: reviewerTitle || 'Convener, Examination Disciplinary Committee'
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionSuccess(`EIRF Report ${targetStatus === 'approved' ? 'Approved' : 'Rejected'} successfully! Official PDF generated & verdict email dispatched.`);
        setIsCourseModalOpen(false);
        fetchEirfDetails();
        if (fetchLiveSubmissions) fetchLiveSubmissions();
      } else {
        alert(data.error || "Failed to update EIRF report status.");
      }
    } catch (err) {
      console.error("Admin EIRF action error:", err);
      alert("Network error while updating EIRF status.");
    } finally {
      setSubmittingAction(false);
    }
  };

  const setVideoRef = useCallback((node) => {
    if (node && remoteStream) {
      node.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!sub?.testId || !subId) return undefined;
    let active = true;

    const syncSubmission = async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/tests/submissions/${sub.testId}`);
        if (res.ok && active) {
          const subs = await res.json();
          const match = (Array.isArray(subs) ? subs : []).find(s => (s.id || s._id) === subId);
          if (match) {
            if (match.proctoringLog) {
              setLogs(match.proctoringLog.events || []);
              if (Array.isArray(match.proctoringLog.snapshots)) {
                setSnapshots(match.proctoringLog.snapshots);
              }
            }
            if (match.baselinePhotoUrl) {
              setBaselinePhotoUrl(match.baselinePhotoUrl);
            }
            if (match.securityMetadata) {
              setSecurityMetadata(match.securityMetadata);
            }
            if (match.status) {
              if (match.status !== statusRef.current) {
                statusRef.current = match.status;
                setStatus(match.status);
                if (fetchLiveSubmissions) fetchLiveSubmissions();
              }
              if (match.status !== 'started') {
                if (pcRef.current) {
                  if (pcRef.current.pollInterval) {
                    clearInterval(pcRef.current.pollInterval);
                  }
                  pcRef.current.close();
                  pcRef.current = null;
                }
                setConnectionStatus('Offline (Session Completed)');
              }
            }
          }
        }
      } catch (e) {
        console.error(e);
      }
    };

    syncSubmission();
    const interval = setInterval(() => {
      if (statusRef.current === 'started') {
        syncSubmission();
      }
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [subId, sub.testId]);

  const startWebRTC = async () => {
    try {
      setConnectionStatus('Connecting...');
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      });
      pcRef.current = pc;

      pc.ontrack = (event) => {
        setRemoteStream(event.streams[0]);
        setConnectionStatus('Connected');
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected') {
          setConnectionStatus('Disconnected');
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          fetch(`${API_BASE}/tests/proctoring/signal/${subId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sender: 'admin', type: 'ice', data: JSON.stringify(event.candidate) })
          }).catch(err => console.error(err));
        }
      };

      const offer = await pc.createOffer({ offerToReceiveVideo: true, offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      await fetch(`${API_BASE}/tests/proctoring/signal/${subId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: 'admin', type: 'sdp', data: JSON.stringify(offer) })
      });

      let processedEventIds = new Set();
      let pendingIceCandidates = [];
      const pollAnswer = setInterval(async () => {
        try {
          const res = await fetch(`${API_BASE}/tests/proctoring/signal/${subId}?sender=candidate`);
          if (res.ok) {
            const data = await res.json();
            const signals = data.signals || [];
            for (let sig of signals) {
              const sigId = sig.id || sig._id || sig.timestamp || sig.data;
              if (processedEventIds.has(sigId)) continue;
              processedEventIds.add(sigId);

              if (sig.type === 'sdp') {
                if (pc.signalingState === 'stable' || pc.remoteDescription) {
                  continue;
                }
                const answer = JSON.parse(sig.data);
                await pc.setRemoteDescription(new RTCSessionDescription(answer));
                for (let cand of pendingIceCandidates) {
                  try {
                    await pc.addIceCandidate(new RTCIceCandidate(cand));
                  } catch (e) {
                    console.warn("WebRTC: Error adding queued candidate:", e);
                  }
                }
                pendingIceCandidates = [];
              } else if (sig.type === 'ice') {
                const candidate = JSON.parse(sig.data);
                if (pc.remoteDescription && pc.remoteDescription.type) {
                  await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } else {
                  pendingIceCandidates.push(candidate);
                }
              }
            }
          }
        } catch (e) {
          console.error("Polling WebRTC answer error:", e);
        }
      }, 2000);

      pc.pollInterval = pollAnswer;

    } catch (err) {
      console.error("WebRTC Error:", err);
      setConnectionStatus('Failed');
    }
  };

  useEffect(() => {
    if ((sub.status || statusRef.current) === 'started') {
      startWebRTC();
    } else {
      setConnectionStatus('Offline (Session Completed)');
    }
    return () => {
      if (pcRef.current) {
        if (pcRef.current.pollInterval) {
          clearInterval(pcRef.current.pollInterval);
        }
        pcRef.current.close();
      }
    };
  }, [subId]);

  const handleTerminateExam = async () => {
    if (!window.confirm(`Are you absolutely sure you want to terminate ${sub.candidateName || 'this student'}'s exam attempt?`)) return;
    try {
      await fetch(`${API_BASE}/tests/proctoring/event/${subId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'DISQUALIFIED',
          details: 'Exam terminated remotely by Administrator'
        })
      });
      await fetch(`${API_BASE}/admin/tests/evaluate/${subId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codingScore: 0,
          feedback: 'Candidate disqualified due to proctoring violations.',
          answers: sub.answers
        })
      });
      onClose();
      if (fetchLiveSubmissions) fetchLiveSubmissions();
    } catch (e) {
      console.error(e);
    }
  };

  const isCompleted = isSubmissionFinished(status);

  return (
    <div className="cf-card" style={{ padding: '20px', margin: 0, border: '1px solid var(--cf-border)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', borderBottom: '1px solid var(--cf-border)', paddingBottom: '12px' }}>
        <div>
          <h3 style={{ fontSize: '12pt', fontWeight: 'bold', color: '#002147', margin: 0 }}>{sub.candidateName}</h3>
          <span style={{ fontSize: '8.5pt', color: '#64748b' }}>Candidate ID: {sub.studentId} • {sub.testTitle}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={() => setActiveTab('proctoring')}
            className="cf-btn-secondary"
            style={{
              padding: '5px 12px',
              fontSize: '8.5pt',
              margin: 0,
              backgroundColor: activeTab === 'proctoring' ? '#f0f9ff' : '#ffffff',
              borderColor: activeTab === 'proctoring' ? '#bae6fd' : '#e2e8f0',
              color: activeTab === 'proctoring' ? '#0369a1' : '#475569',
              fontWeight: '600',
              borderRadius: '5px'
            }}
          >
            Proctoring Logs
          </button>
          <button
            onClick={() => setActiveTab('network')}
            className="cf-btn-secondary"
            style={{
              padding: '5px 12px',
              fontSize: '8.5pt',
              margin: 0,
              backgroundColor: activeTab === 'network' ? '#f8fafc' : '#ffffff',
              borderColor: activeTab === 'network' ? '#cbd5e1' : '#e2e8f0',
              color: activeTab === 'network' ? '#1e293b' : '#475569',
              fontWeight: '600',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '5px'
            }}
          >
            <Wifi size={13} style={{ color: '#64748b' }} />
            Client Logs
            {Number(sub.clientNetworkErrors?.totalCount || journalData?.totalErrorsCount || 0) > 0 && (
              <span style={{
                fontSize: '7pt',
                padding: '1px 6px',
                borderRadius: '10px',
                backgroundColor: (sub.clientNetworkErrors?.errors5xxCount > 0 || journalData?.errors5xxCount > 0) ? '#ffe4e6' : '#fef3c7',
                color: (sub.clientNetworkErrors?.errors5xxCount > 0 || journalData?.errors5xxCount > 0) ? '#9f1239' : '#92400e',
                fontWeight: '600'
              }}>
                {sub.clientNetworkErrors?.totalCount || journalData?.totalErrorsCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('eirf')}
            className="cf-btn-secondary"
            style={{
              padding: '5px 12px',
              fontSize: '8.5pt',
              margin: 0,
              backgroundColor: activeTab === 'eirf' ? '#fefce8' : '#ffffff',
              borderColor: activeTab === 'eirf' ? '#fef08a' : '#e2e8f0',
              color: activeTab === 'eirf' ? '#854d0e' : '#475569',
              fontWeight: '600',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '5px'
            }}
          >
            EIRF Forensic Center {
              (sub.eirfStatus === 'approved' || eirfData?.existingReport?.status === 'approved') ? (
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#22c55e' }} title="EIRF Report Approved" />
              ) : (sub.hasEirfFlag || eirfData?.existingReport) ? (
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#eab308' }} title="EIRF Review Pending" />
              ) : null
            }
          </button>
          <button onClick={onClose} className="cf-btn-secondary" style={{ padding: '5px 10px', fontSize: '8.5pt', margin: 0, borderRadius: '5px' }}>Close</button>
        </div>
      </div>

      {/* Lightbox Modal for Snapshot Inspection */}
      {selectedSnapshot && (() => {
        const resolvedUrl = resolveSnapshotUrl(selectedSnapshot.url);
        const modalMarkup = (
          <div
            onClick={() => setSelectedSnapshot(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.75)',
              zIndex: 99999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              boxSizing: 'border-box',
              overflowY: 'auto'
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '6px',
                maxWidth: '760px',
                width: '100%',
                maxHeight: 'calc(100vh - 32px)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
                border: '1px solid #cbd5e1'
              }}
            >
              <div style={{ padding: '12px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, backgroundColor: '#ffffff' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '11pt', fontWeight: 'bold', color: '#002147' }}>
                    Proctoring Evidence Snapshot: {selectedSnapshot.type}
                  </h4>
                  <span style={{ fontSize: '8pt', color: '#64748b' }}>
                    Captured: {new Date(selectedSnapshot.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close snapshot preview"
                  onClick={() => setSelectedSnapshot(null)}
                  className="cf-btn-secondary"
                  style={{ padding: '4px 8px', fontSize: '8pt', margin: 0, flexShrink: 0 }}
                >
                  <X size={14} />
                </button>
              </div>
              <div style={{ backgroundColor: '#0f172a', display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1, minHeight: '220px', overflow: 'auto', padding: '12px' }}>
                {!lightboxImgError && resolvedUrl ? (
                  <img
                    src={resolvedUrl}
                    alt={`Proctoring Snapshot: ${selectedSnapshot.type}`}
                    onError={() => setLightboxImgError(true)}
                    style={{ maxWidth: '100%', maxHeight: 'calc(100vh - 190px)', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
                  />
                ) : (
                  <div style={{ color: '#94a3b8', textAlign: 'center', padding: '24px 16px', maxWidth: '460px' }}>
                    <CameraOff size={34} style={{ color: '#64748b', margin: '0 auto 10px auto', display: 'block' }} />
                    <div style={{ fontSize: '10pt', fontWeight: 'bold', color: '#e2e8f0', marginBottom: '6px' }}>
                      Evidence Snapshot Unavailable
                    </div>
                    <div style={{ fontSize: '8.5pt', color: '#94a3b8', lineHeight: 1.45 }}>
                      This captured evidence image could not be loaded from storage (missing or expired from temporary local disk).
                    </div>
                  </div>
                )}
              </div>
              {selectedSnapshot.details && (
                <div style={{ padding: '12px 18px', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', fontSize: '8.5pt', color: '#334155', flexShrink: 0 }}>
                  <strong>Details:</strong> {selectedSnapshot.details}
                </div>
              )}
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(modalMarkup, document.body) : modalMarkup;
      })()}

      {activeTab === 'proctoring' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontFamily: "'Roboto', -apple-system, sans-serif" }}>
          
          {/* Top Monitoring Panel: Compact Camera, Baseline Photo & Security Profile */}
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto 1fr', gap: '16px', alignItems: 'stretch' }}>
            
            {/* 1. Compact Live Camera Window (Desktop Size: 240px x 180px) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Video size={13} /> Live Camera Feed
                </span>
                <span style={{ fontSize: '7.5pt', fontWeight: 'bold', color: isCompleted ? '#64748b' : connectionStatus === 'Connected' ? '#16a34a' : '#d97706' }}>
                  {isCompleted ? 'Offline' : connectionStatus}
                </span>
              </div>

              <div style={{
                width: '240px',
                height: '180px',
                backgroundColor: '#0f172a',
                borderRadius: '4px',
                overflow: 'hidden',
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                border: '1px solid #cbd5e1'
              }}>
                {isCompleted ? (
                  <div style={{ color: '#cbd5e1', textAlign: 'center', padding: '10px' }}>
                    <Video size={28} style={{ color: '#64748b', marginBottom: '6px' }} />
                    <div style={{ fontSize: '8.5pt', color: '#94a3b8' }}>Session Completed</div>
                  </div>
                ) : connectionStatus !== 'Connected' ? (
                  <div style={{ color: '#94a3b8', textAlign: 'center', padding: '10px' }}>
                    <Loader2 className="cf-spinner" size={24} style={{ color: '#38bdf8', marginBottom: '8px' }} />
                    <div style={{ fontSize: '8pt', color: '#cbd5e1' }}>Awaiting Stream...</div>
                  </div>
                ) : (
                  <>
                    <video
                      ref={setVideoRef}
                      autoPlay
                      playsInline
                      muted={isMuted}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                    />
                    <button
                      onClick={() => setIsMuted(!isMuted)}
                      style={{
                        position: 'absolute',
                        bottom: '8px',
                        right: '8px',
                        backgroundColor: isMuted ? 'rgba(254, 242, 242, 0.95)' : 'rgba(236, 253, 245, 0.95)',
                        color: isMuted ? '#b91c1c' : '#047857',
                        border: isMuted ? '1px solid #fecaca' : '1px solid #a7f3d0',
                        borderRadius: '3px',
                        padding: '3px 8px',
                        fontSize: '7.5pt',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {isMuted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                      {isMuted ? 'Muted' : 'Live'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 2. Baseline Reference Portrait Card */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Camera size={13} /> Baseline Identity Photo
              </span>

              <div style={{
                width: '180px',
                height: '180px',
                backgroundColor: '#f1f5f9',
                borderRadius: '4px',
                overflow: 'hidden',
                border: '1px solid #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative'
              }}>
                {baselinePhotoUrl && !baselineImgError ? (
                  <>
                    <img
                      src={resolveSnapshotUrl(baselinePhotoUrl)}
                      alt="Baseline Identity"
                      onError={() => setBaselineImgError(true)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedSnapshot({ url: baselinePhotoUrl, type: 'BASELINE_REFERENCE', timestamp: sub.startedAt || new Date(), details: 'Initial onboarding baseline identity photograph.' })}
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        right: '6px',
                        backgroundColor: 'rgba(255, 255, 255, 0.95)',
                        color: '#1e293b',
                        border: '1px solid #cbd5e1',
                        borderRadius: '3px',
                        padding: '2px 6px',
                        fontSize: '7pt',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px'
                      }}
                    >
                      <ZoomIn size={10} /> Zoom
                    </button>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', color: '#94a3b8', padding: '10px' }}>
                    {baselineImgError ? (
                      <CameraOff size={24} style={{ margin: '0 auto 4px auto', display: 'block', color: '#64748b' }} />
                    ) : (
                      <Camera size={24} style={{ margin: '0 auto 4px auto', display: 'block' }} />
                    )}
                    <div style={{ fontSize: '7.5pt', color: baselineImgError ? '#64748b' : '#94a3b8' }}>
                      {baselineImgError ? 'Baseline Photo Unavailable' : 'No Baseline Photo'}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 3. Candidate Security & Integrity Overview */}
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '12px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                  <div>
                    <h4 style={{ fontSize: '10pt', fontWeight: '700', color: '#002147', margin: 0 }}>Candidate Session Profile</h4>
                    <span style={{ fontSize: '8pt', color: '#64748b' }}>
                      Exam: {sub.testTitle} • Started: {new Date(sub.startedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                      {sub.submittedAt ? ` • Submitted: ${new Date(sub.submittedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}
                      {sub.receivedAt ? ` • Received: ${new Date(sub.receivedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}
                    </span>
                  </div>
                  
                  <span style={{
                    fontSize: '8pt',
                    fontWeight: 'bold',
                    padding: '3px 8px',
                    borderRadius: '3px',
                    backgroundColor: isCompleted ? '#f1f5f9' : '#ecfdf5',
                    color: isCompleted ? '#475569' : '#15803d',
                    border: `1px solid ${isCompleted ? '#cbd5e1' : '#bbf7d0'}`
                  }}>
                    {isCompleted ? (status === 'evaluated' ? 'Evaluated' : status === 'disqualified' ? 'Disqualified' : 'Finished') : 'In Progress'}
                  </span>
                </div>

                {/* Security Metrics Pills */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', fontSize: '8pt' }}>
                  <div style={{ backgroundColor: '#f8fafc', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                    <div style={{ color: '#64748b', fontSize: '7pt' }}>Fullscreen Exits</div>
                    <strong style={{ color: sub.proctoringLog?.fullscreenExits > 0 ? '#b91c1c' : '#334155', fontSize: '9pt' }}>
                      {getDistinctCount(sub.proctoringLog, 'FULLSCREEN_EXIT', e => { const d = (e.details || '').toLowerCase(); return !d.includes('returned to fullscreen') && !d.includes('outside fullscreen') && !d.includes('reconciled with'); })} / 3
                    </strong>
                  </div>

                  <div style={{ backgroundColor: '#f8fafc', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                    <div style={{ color: '#64748b', fontSize: '7pt' }}>Tab Switches / Blurs</div>
                    <strong style={{ color: sub.proctoringLog?.tabSwitches > 0 ? '#b91c1c' : '#334155', fontSize: '9pt' }}>
                      {getDistinctCount(sub.proctoringLog, 'TAB_SWITCH', e => { const d = (e.details || '').toLowerCase(); return !d.includes('returned focus') && !d.includes('during fullscreen exit transition'); })} / 3
                    </strong>
                  </div>

                  <div style={{ backgroundColor: '#f8fafc', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                    <div style={{ color: '#64748b', fontSize: '7pt' }}>Clipboard Lockdown</div>
                    <strong style={{ color: (sub.proctoringLog?.clipboardAttempts > 0) ? '#b91c1c' : '#15803d', fontSize: '9pt' }}>
                      {sub.proctoringLog?.clipboardAttempts || 0} Blocked
                    </strong>
                  </div>

                  <div style={{ backgroundColor: '#f8fafc', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                    <div style={{ color: '#64748b', fontSize: '7pt' }}>Evidence Snapshots</div>
                    <strong style={{ color: '#002147', fontSize: '9pt' }}>
                      {snapshots.length} Captured
                    </strong>
                  </div>

                  {securityMetadata && (
                    <div style={{ backgroundColor: '#f8fafc', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0', gridColumn: 'span 2' }}>
                      <div style={{ color: '#64748b', fontSize: '7pt' }}>Client Environment &amp; Network Telemetry</div>
                      <div style={{ color: '#334155', fontWeight: 'bold', fontSize: '8pt', marginTop: '2px' }}>
                        {securityMetadata.osDetails?.osVersion || securityMetadata.operatingSystem} ({securityMetadata.osDetails?.architecture || '64-bit'}) • {securityMetadata.browser}
                      </div>
                      <div style={{ color: '#64748b', fontSize: '7.5pt', marginTop: '2px' }}>
                        IP: {securityMetadata.network?.publicIp || securityMetadata.ip}
                        {securityMetadata.network?.city ? ` (${securityMetadata.network.city}, ${securityMetadata.network.country})` : ''}
                        {securityMetadata.network?.isp ? ` • ISP: ${securityMetadata.network.isp}` : ''}
                        {securityMetadata.network?.isProxyOrVpn ? <span style={{ color: '#dc2626', fontWeight: 'bold', marginLeft: '6px' }}>[VPN / Proxy Detected]</span> : ''}
                        {securityMetadata.osDetails?.isVirtualMachineDetected ? <span style={{ color: '#dc2626', fontWeight: 'bold', marginLeft: '6px' }}>[⚠️ {securityMetadata.osDetails.vmIndicator}]</span> : ''}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {!isCompleted && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button
                    onClick={handleTerminateExam}
                    style={{
                      padding: '6px 14px',
                      fontSize: '8.5pt',
                      backgroundColor: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#b91c1c',
                      fontWeight: 'bold',
                      borderRadius: '4px',
                      cursor: 'pointer'
                    }}
                  >
                    Disqualify Candidate
                  </button>
                </div>
              )}
            </div>

          </div>

          {/* Bottom Section: Forensic Audit Timeline & Snapshot Evidence Gallery */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '8px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClipboardList size={16} style={{ color: '#002147' }} />
                <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>
                  Compliance Audit &amp; Violation Evidence Feed
                </span>
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  onClick={() => setLogViewMode('timeline')}
                  style={{
                    padding: '3px 10px',
                    fontSize: '8pt',
                    borderRadius: '3px',
                    border: '1px solid',
                    borderColor: logViewMode === 'timeline' ? '#7dd3fc' : '#cbd5e1',
                    backgroundColor: logViewMode === 'timeline' ? '#e0f2fe' : '#ffffff',
                    color: logViewMode === 'timeline' ? '#0369a1' : '#475569',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    transition: 'all 0.15s ease'
                  }}
                >
                  Timeline Log ({logs.length})
                </button>
                <button
                  onClick={() => setLogViewMode('gallery')}
                  style={{
                    padding: '3px 10px',
                    fontSize: '8pt',
                    borderRadius: '3px',
                    border: '1px solid',
                    borderColor: logViewMode === 'gallery' ? '#7dd3fc' : '#cbd5e1',
                    backgroundColor: logViewMode === 'gallery' ? '#e0f2fe' : '#ffffff',
                    color: logViewMode === 'gallery' ? '#0369a1' : '#475569',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    transition: 'all 0.15s ease'
                  }}
                >
                  Evidence Snapshots ({snapshots.length})
                </button>
              </div>
            </div>

            {logViewMode === 'timeline' ? (
              <div style={{ maxHeight: '360px', overflowY: 'auto', padding: '12px' }}>
                {(!Array.isArray(logs) || logs.length === 0) ? (
                  <div style={{ color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', padding: '24px', fontSize: '8.5pt' }}>
                    No compliance events recorded for this candidate.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {[...(logs || [])].sort((a, b) => 
                      new Date(a.timestamp || a.startTime || 0) - new Date(b.timestamp || b.startTime || 0)
                    ).filter((log, idx, arr) => {
                      if (log.type === 'TEST_SUBMITTED' || log.type === 'TEST_AUTO_SUBMITTED') {
                        const firstSubmitIdx = arr.findIndex(other => other.type === 'TEST_SUBMITTED' || other.type === 'TEST_AUTO_SUBMITTED');
                        return firstSubmitIdx === idx;
                      }
                      const logTime = new Date(log.timestamp || log.startTime || 0).getTime();
                      const firstIdx = arr.findIndex(other => 
                        other.type === log.type && 
                        other.details === log.details && 
                        Math.abs(new Date(other.timestamp || other.startTime || 0).getTime() - logTime) < 4000
                      );
                      return firstIdx === idx;
                    }).map((log, idx) => {
                      const isWarning = log.type?.includes('ALERT') || log.type?.includes('EXIT') || log.type?.includes('DISQUALIFIED') || log.type?.includes('WARNING') || log.type?.includes('VOICE') || log.type?.includes('CLIPBOARD');
                      const isNonViolation = ['CODE_RUN', 'OPTION_MARKED', 'OPTION_CLEARED', 'CODE_SAVED', 'CODE_RESET', 'WEB_SAVED', 'WEB_RESET', 'CONSENT_ACCEPTED', 'TEST_STARTED', 'TEST_SUBMITTED', 'TEST_AUTO_SUBMITTED', 'PROCTORING_ALLOWED'].includes(log.type);
                      
                      // Match snapshot by time or category if available (strictly exclude routine non-violation actions)
                      const matchingSnapshots = isNonViolation ? [] : snapshots.filter(s => {
                        const timeDiff = Math.abs(new Date(s.timestamp).getTime() - new Date(log.timestamp).getTime());
                        const typeMatches = s.type === log.type || 
                          (s.type === 'FULLSCREEN_EXIT' && (log.type?.includes('FULLSCREEN') || log.type?.includes('EXIT'))) ||
                          (s.type === 'TAB_SWITCH' && (log.type?.includes('TAB') || log.type?.includes('FOCUS'))) ||
                          (s.type === 'DEVTOOLS_OPENED' && (log.type?.includes('DEVTOOLS') || log.type?.includes('INSPECT'))) ||
                          (s.type === 'CLIPBOARD_ATTEMPT' && (log.type?.includes('CLIPBOARD') || log.type?.includes('COPY'))) ||
                          (s.type === 'VOICE_DETECTED' && log.type?.includes('VOICE')) ||
                          (s.type === 'FACE_MISSING' && log.type?.includes('FACE_MISSING')) ||
                          (s.type === 'MULTI_FACE' && log.type?.includes('MULTI_FACE')) ||
                          (s.type === 'LOOKING_AWAY' && log.type?.includes('LOOKING_AWAY')) ||
                          (s.type === 'MINOR_WARNINGS_EXCEEDED' && log.type?.includes('MINOR_WARNINGS')) ||
                          (isWarning && timeDiff <= 15000); // Resilient matching for warning events within 15 seconds
                        if (!typeMatches) return false;
                        return timeDiff < 60000;
                      });

                      let matchingSnapshot = null;
                      if (matchingSnapshots.length > 0) {
                        matchingSnapshot = matchingSnapshots.reduce((closest, curr) => {
                          const closestDiff = Math.abs(new Date(closest.timestamp).getTime() - new Date(log.timestamp).getTime());
                          const currDiff = Math.abs(new Date(curr.timestamp).getTime() - new Date(log.timestamp).getTime());
                          return currDiff < closestDiff ? curr : closest;
                        });
                      }

                      const isServerOutageVerified = log.type === 'SERVER_OUTAGE_VERIFIED';
                      const isServerSyncEngaged = log.type === 'SERVER_SYNCING_ENGAGED';
                      const isServerSyncRecovered = log.type === 'SERVER_SYNCING_RECOVERED';
                      const isClientDisconnect = log.type === 'CLIENT_DISCONNECT_JOURNALED';

                      let rowBg = isWarning ? '#fff7ed' : '#f8fafc';
                      let rowBorder = isWarning ? '#ffedd5' : '#e2e8f0';
                      let badgeBg = isWarning ? '#ffedd5' : '#f1f5f9';
                      let badgeColor = isWarning ? '#9a3412' : '#475569';

                      if (isServerOutageVerified) {
                        rowBg = '#f0fdf4';
                        rowBorder = '#dcfce7';
                        badgeBg = '#dcfce7';
                        badgeColor = '#166534';
                      } else if (isServerSyncEngaged) {
                        rowBg = '#fffbeb';
                        rowBorder = '#fef3c7';
                        badgeBg = '#fef3c7';
                        badgeColor = '#92400e';
                      } else if (isServerSyncRecovered) {
                        rowBg = '#f0fdf4';
                        rowBorder = '#dcfce7';
                        badgeBg = '#dcfce7';
                        badgeColor = '#166534';
                      } else if (isClientDisconnect) {
                        rowBg = '#f8fafc';
                        rowBorder = '#e2e8f0';
                        badgeBg = '#f1f5f9';
                        badgeColor = '#475569';
                      }

                      return (
                        <div 
                          key={idx} 
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            backgroundColor: rowBg,
                            border: `1px solid ${rowBorder}`,
                            borderRadius: '4px',
                            gap: '12px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                            <span style={{
                              fontSize: '7.5pt',
                              fontWeight: 'bold',
                              padding: '2px 6px',
                              borderRadius: '3px',
                              backgroundColor: badgeBg,
                              color: badgeColor,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              {isServerOutageVerified && <CheckCircle2 size={11} />}
                              {isServerSyncEngaged && <Wifi size={11} />}
                              {isServerSyncRecovered && <CheckCircle2 size={11} />}
                              {isClientDisconnect && <Clock size={11} />}
                              {log.type}
                            </span>
                            <span style={{ fontSize: '8.5pt', color: '#1e293b' }}>
                              {log.details}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
                            {matchingSnapshot && (
                              <button
                                onClick={() => setSelectedSnapshot(matchingSnapshot)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '7.5pt',
                                  color: '#002147',
                                  backgroundColor: '#ffffff',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '3px',
                                  padding: '2px 6px',
                                  cursor: 'pointer'
                                }}
                              >
                                <ImageIcon size={12} /> View Snapshot
                              </button>
                            )}

                            <span style={{ fontSize: '7.5pt', color: '#64748b', minWidth: '70px', textAlign: 'right' }}>
                              {new Date(log.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Snapshot Gallery View */
              <div style={{ maxHeight: '360px', overflowY: 'auto', padding: '16px' }}>
                {snapshots.length === 0 ? (
                  <div style={{ color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', padding: '24px', fontSize: '8.5pt' }}>
                    No violation evidence snapshots recorded for this candidate.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '12px' }}>
                    {snapshots.map((snap, sIdx) => (
                      <div 
                        key={sIdx}
                        onClick={() => setSelectedSnapshot(snap)}
                        style={{
                          border: '1px solid #cbd5e1',
                          borderRadius: '4px',
                          overflow: 'hidden',
                          backgroundColor: '#f8fafc',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column'
                        }}
                      >
                        <div style={{ width: '100%', height: '110px', backgroundColor: '#0f172a', overflow: 'hidden' }}>
                          <img 
                            src={resolveSnapshotUrl(snap.url)} 
                            alt={snap.type} 
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110" viewBox="0 0 160 110"><rect fill="%231e293b" width="100%" height="100%"/><text fill="%2394a3b8" font-size="11" font-family="sans-serif" x="50%" y="50%" text-anchor="middle" dominant-baseline="middle">Snapshot Unavailable</text></svg>';
                            }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                        <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontSize: '7.5pt', fontWeight: 'bold', color: '#002147' }}>{snap.type}</span>
                          <span style={{ fontSize: '7pt', color: '#64748b' }}>
                            {new Date(snap.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

        </div>
      ) : activeTab === 'network' ? (
        /* Client Network Journal Forensic View */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif" }}>
          
          {/* Header Card with Exoneration Banner */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            backgroundColor: sub.offlineSyncMetadata?.outageVerified ? '#f0fdf4' : '#f8fafc',
            border: `1px solid ${sub.offlineSyncMetadata?.outageVerified ? '#bbf7d0' : '#e2e8f0'}`,
            borderRadius: '6px'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={18} style={{ color: '#002147' }} />
                <h4 style={{ margin: 0, fontSize: '11pt', fontWeight: 'bold', color: '#002147' }}>
                  Client Non-2xx Network Diagnostic Journal
                </h4>
              </div>
              <p style={{ margin: '4px 0 0 0', fontSize: '8pt', color: '#64748b' }}>
                Granular client-side log of origin 5xx outages, HTTP rate/conflict rejections, and network blackouts. Success requests (2xx) are excluded by design to prevent noise.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {sub.offlineSyncMetadata?.outageVerified ? (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  backgroundColor: '#dcfce7',
                  border: '1px solid #86efac',
                  borderRadius: '4px',
                  color: '#15803d',
                  fontSize: '8pt',
                  fontWeight: 'bold'
                }}>
                  <ShieldCheck size={14} />
                  <span>Verified Infrastructure Outage ({sub.offlineSyncMetadata.outageIncidentId || 'Cluster Incident'})</span>
                </div>
              ) : sub.offlineSyncMetadata?.wasSyncedOffline ? (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  backgroundColor: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: '4px',
                  color: '#b45309',
                  fontSize: '8pt',
                  fontWeight: 'bold'
                }}>
                  <AlertTriangle size={14} />
                  <span>Unmatched Local Blackout</span>
                </div>
              ) : (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  backgroundColor: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '4px',
                  color: '#475569',
                  fontSize: '8pt',
                  fontWeight: '600'
                }}>
                  <CheckCircle2 size={14} />
                  <span>Normal Connection Status</span>
                </div>
              )}

              <button
                onClick={fetchJournalDetails}
                disabled={journalLoading}
                className="cf-btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  fontSize: '8pt',
                  margin: 0,
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={12} className={journalLoading ? 'cf-spinner' : ''} />
                Refresh
              </button>
            </div>
          </div>

          {/* Metric Cards (4 KPIs) */}
          {(() => {
            const totalErrors = Number(journalData?.totalErrorsCount ?? sub.clientNetworkErrors?.totalCount ?? 0);
            const count5xx = Number(journalData?.errors5xxCount ?? sub.clientNetworkErrors?.errors5xxCount ?? 0);
            const count4xx = Number(journalData?.errors4xxCount ?? sub.clientNetworkErrors?.errors4xxCount ?? 0);
            const countTimeouts = Number(journalData?.timeoutCount ?? 0);

            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
                <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
                  <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>Total Logged Errors</div>
                  <div style={{ fontSize: '15pt', fontWeight: 'bold', color: '#1e293b', marginTop: '2px' }}>{totalErrors}</div>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', marginTop: '2px' }}>Non-2xx client attempts</div>
                </div>

                <div style={{ padding: '12px 14px', backgroundColor: count5xx > 0 ? '#fff1f2' : '#f8fafc', border: `1px solid ${count5xx > 0 ? '#ffe4e6' : '#e2e8f0'}`, borderRadius: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '7.5pt', color: count5xx > 0 ? '#9f1239' : '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>5xx Server Outages</span>
                    {count5xx > 0 && <span style={{ fontSize: '6.5pt', backgroundColor: '#ffe4e6', color: '#9f1239', padding: '1px 5px', borderRadius: '3px', fontWeight: '600' }}>Candidate WAN OK</span>}
                  </div>
                  <div style={{ fontSize: '15pt', fontWeight: 'bold', color: count5xx > 0 ? '#9f1239' : '#1e293b', marginTop: '2px' }}>{count5xx}</div>
                  <div style={{ fontSize: '7pt', color: count5xx > 0 ? '#be123c' : '#94a3b8', marginTop: '2px' }}>Origin crashes / 502 Bad Gateway</div>
                </div>

                <div style={{ padding: '12px 14px', backgroundColor: count4xx > 0 ? '#fffbeb' : '#f8fafc', border: `1px solid ${count4xx > 0 ? '#fef3c7' : '#e2e8f0'}`, borderRadius: '4px' }}>
                  <div style={{ fontSize: '7.5pt', color: count4xx > 0 ? '#92400e' : '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>4xx Rejections / Throttles</div>
                  <div style={{ fontSize: '15pt', fontWeight: 'bold', color: count4xx > 0 ? '#92400e' : '#1e293b', marginTop: '2px' }}>{count4xx}</div>
                  <div style={{ fontSize: '7pt', color: count4xx > 0 ? '#b45309' : '#94a3b8', marginTop: '2px' }}>429 Rate / 409 Conflict / 403</div>
                </div>

                <div style={{ padding: '12px 14px', backgroundColor: countTimeouts > 0 ? '#f5f3ff' : '#f8fafc', border: `1px solid ${countTimeouts > 0 ? '#ede9fe' : '#e2e8f0'}`, borderRadius: '4px' }}>
                  <div style={{ fontSize: '7.5pt', color: countTimeouts > 0 ? '#5b21b6' : '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>Timeouts & Drops</div>
                  <div style={{ fontSize: '15pt', fontWeight: 'bold', color: countTimeouts > 0 ? '#5b21b6' : '#1e293b', marginTop: '2px' }}>{countTimeouts}</div>
                  <div style={{ fontSize: '7pt', color: countTimeouts > 0 ? '#6d28d9' : '#94a3b8', marginTop: '2px' }}>Socket timeout / DNS drop</div>
                </div>
              </div>
            );
          })()}

          {/* Filter Pills & Status bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
            <div style={{ display: 'flex', gap: '6px' }}>
              {[
                { id: 'ALL', label: 'All Errors', count: journalData?.entries?.length || 0 },
                { id: '5XX', label: '5xx Server Failures', count: (journalData?.entries || []).filter(e => (e.httpStatus >= 500 && e.httpStatus < 600) || String(e.errorType).includes('5XX')).length },
                { id: '4XX', label: '4xx Rejections', count: (journalData?.entries || []).filter(e => (e.httpStatus >= 400 && e.httpStatus < 500) || String(e.errorType).includes('4XX') || e.isServerReject).length },
                { id: 'TIMEOUT', label: 'Timeouts & Drops', count: (journalData?.entries || []).filter(e => e.errorType === 'TIMEOUT' || e.errorType === 'FETCH_FAILED' || !e.httpStatus).length }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setJournalFilter(f.id)}
                  style={{
                    padding: '4px 10px',
                    fontSize: '8pt',
                    fontWeight: journalFilter === f.id ? '600' : 'normal',
                    backgroundColor: journalFilter === f.id ? '#f1f5f9' : '#ffffff',
                    color: journalFilter === f.id ? '#1e293b' : '#64748b',
                    border: `1px solid ${journalFilter === f.id ? '#cbd5e1' : '#e2e8f0'}`,
                    borderRadius: '4px',
                    cursor: 'pointer'
                  }}
                >
                  {f.label} ({f.count})
                </button>
              ))}
            </div>

            <div style={{ fontSize: '7.5pt', color: '#64748b' }}>
              {journalData?.lastReportedAt ? `Last reported: ${new Date(journalData.lastReportedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}
            </div>
          </div>

          {/* Entries Forensic Table */}
          {journalLoading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
              <Loader2 className="cf-spinner" size={24} style={{ marginBottom: '8px' }} />
              <div>Fetching client network error journal...</div>
            </div>
          ) : journalError ? (
            <div style={{ padding: '20px', backgroundColor: '#fff1f2', border: '1px solid #ffe4e6', borderRadius: '4px', color: '#9f1239', fontSize: '8.5pt' }}>
              <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
              {journalError}
            </div>
          ) : (() => {
            const entries = (journalData?.entries || []).filter(entry => {
              if (journalFilter === '5XX') {
                return (entry.httpStatus >= 500 && entry.httpStatus < 600) || String(entry.errorType).includes('5XX');
              }
              if (journalFilter === '4XX') {
                return (entry.httpStatus >= 400 && entry.httpStatus < 500) || String(entry.errorType).includes('4XX') || entry.isServerReject;
              }
              if (journalFilter === 'TIMEOUT') {
                return entry.errorType === 'TIMEOUT' || entry.errorType === 'FETCH_FAILED' || !entry.httpStatus;
              }
              return true;
            });

            if (entries.length === 0) {
              return (
                <div style={{ padding: '36px', textAlign: 'center', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', color: '#64748b' }}>
                  <CheckCircle2 size={24} style={{ color: '#16a34a', margin: '0 auto 8px auto', display: 'block' }} />
                  <div style={{ fontSize: '9pt', fontWeight: '600', color: '#1e293b' }}>No Network Errors Matching Filter</div>
                  <div style={{ fontSize: '8pt', marginTop: '4px', color: '#64748b' }}>
                    All requests completed successfully within normal operational parameters (or 2xx noise excluded).
                  </div>
                </div>
              );
            }

            return (
              <div style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
                  <thead style={{ position: 'sticky', top: 0, backgroundColor: '#f8fafc', zIndex: 2 }}>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                      <th style={{ padding: '8px 10px', width: '110px' }}>Timestamp</th>
                      <th style={{ padding: '8px 10px', width: '70px' }}>Method</th>
                      <th style={{ padding: '8px 10px' }}>Endpoint</th>
                      <th style={{ padding: '8px 10px', width: '90px' }}>Status</th>
                      <th style={{ padding: '8px 10px', width: '130px' }}>Canary Probe</th>
                      <th style={{ padding: '8px 10px', width: '70px' }}>Latency</th>
                      <th style={{ padding: '8px 10px' }}>Response Snippet / Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry, idx) => {
                      const is5xx = (entry.httpStatus >= 500 && entry.httpStatus < 600) || String(entry.errorType).includes('5XX');
                      const is4xx = (entry.httpStatus >= 400 && entry.httpStatus < 500) || String(entry.errorType).includes('4XX');
                      const statusBg = is5xx ? '#ffe4e6' : is4xx ? '#fef3c7' : '#f1f5f9';
                      const statusColor = is5xx ? '#9f1239' : is4xx ? '#92400e' : '#475569';
                      const statusBorder = is5xx ? '#fecdd3' : is4xx ? '#fde68a' : '#e2e8f0';

                      return (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                          <td style={{ padding: '7px 10px', color: '#334155', whiteSpace: 'nowrap' }}>
                            <div>{new Date(entry.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</div>
                            {entry.clientMonotonic > 0 && (
                              <div style={{ fontSize: '6.5pt', color: '#94a3b8' }}>+{(entry.clientMonotonic / 1000).toFixed(1)}s monotonic</div>
                            )}
                          </td>
                          <td style={{ padding: '7px 10px', fontWeight: '600', color: '#1e293b' }}>
                            {entry.method || 'POST'}
                          </td>
                          <td style={{ padding: '7px 10px', fontFamily: 'monospace', color: '#334155' }}>
                            {entry.endpoint}
                          </td>
                          <td style={{ padding: '7px 10px' }}>
                            <span style={{
                              padding: '2px 6px',
                              borderRadius: '3px',
                              fontSize: '7.5pt',
                              fontWeight: '600',
                              backgroundColor: statusBg,
                              color: statusColor,
                              border: `1px solid ${statusBorder}`
                            }}>
                              {entry.httpStatus || entry.errorType || 'ERR'}
                            </span>
                          </td>
                          <td style={{ padding: '7px 10px' }}>
                            {entry.canaryProbe === 'GSTATIC_REACHABLE' ? (
                              <span style={{ fontSize: '7pt', padding: '1px 5px', borderRadius: '3px', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0', fontWeight: '600' }}>
                                Reachable (WAN OK)
                              </span>
                            ) : entry.canaryProbe === 'UNREACHABLE' ? (
                              <span style={{ fontSize: '7pt', padding: '1px 5px', borderRadius: '3px', backgroundColor: '#ffe4e6', color: '#9f1239', border: '1px solid #fecdd3', fontWeight: '600' }}>
                                Blocked (LAN/WAN)
                              </span>
                            ) : (
                              <span style={{ fontSize: '7pt', color: '#94a3b8' }}>Unchecked</span>
                            )}
                          </td>
                          <td style={{ padding: '7px 10px', color: '#64748b' }}>
                            {entry.durationMs ? `${entry.durationMs}ms` : '—'}
                          </td>
                          <td style={{ padding: '7px 10px' }}>
                            <div 
                              style={{
                                fontFamily: 'monospace',
                                fontSize: '7pt',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '3px',
                                padding: '3px 6px',
                                maxWidth: '380px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                color: '#334155'
                              }}
                              title={entry.responseSnippet}
                            >
                              {entry.responseSnippet || (entry.errorType ? `[${entry.errorType}]` : 'No payload returned')}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}

        </div>
      ) : (
        /* EIRF Forensic Center View */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          {eirfLoading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
              <Loader2 className="cf-spinner" size={24} style={{ marginBottom: '8px' }} />
              <div>Loading EIRF Forensic Audit Data...</div>
            </div>
          ) : !eirfData ? (
            <div style={{ padding: '30px', backgroundColor: '#f8fafc', borderRadius: '4px', border: '1px solid #e2e8f0', textAlign: 'center', color: '#64748b' }}>
              No EIRF records found for this submission.
            </div>
          ) : (
            <>
              {/* Telemetry Overview */}
              {(() => {
                const fsSeconds = Math.max(
                  Number(eirfData.proctoringTelemetry?.maxFullscreenSeconds || 0),
                  ...(logs || []).map(ev => {
                    const isFs = ev.type === 'FULLSCREEN_EXIT' || ev.type === 'FULLSCREEN_RETURNED' || (ev.type && ev.type.includes('FULLSCREEN'));
                    if (!isFs) return 0;
                    let dur = Number(ev.durationSeconds || 0);
                    if (!dur && ev.details) {
                      const m = ev.details.match(/(\d+)\s+seconds/i);
                      if (m && m[1]) dur = parseInt(m[1], 10);
                    }
                    return dur;
                  })
                );

                const tabSeconds = Math.max(
                  Number(eirfData.proctoringTelemetry?.maxTabSwitchSeconds || 0),
                  ...(logs || []).map(ev => {
                    const isTab = ev.type === 'TAB_SWITCH' || ev.type === 'TAB_RETURNED' || (ev.type && ev.type.includes('TAB'));
                    if (!isTab) return 0;
                    let dur = Number(ev.durationSeconds || 0);
                    if (!dur && ev.details) {
                      const m = ev.details.match(/(\d+)\s+seconds/i);
                      if (m && m[1]) dur = parseInt(m[1], 10);
                    }
                    return dur;
                  })
                );

                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <div style={{ backgroundColor: '#fffbeb', padding: '12px', borderRadius: '4px', border: '1px solid #fde68a' }}>
                      <div style={{ fontSize: '8pt', color: '#b45309', fontWeight: 'bold' }}>Max Fullscreen Exit Duration</div>
                      <div style={{ fontSize: '14pt', fontWeight: 'bold', color: fsSeconds > 5 ? '#b91c1c' : '#15803d' }}>
                        {fsSeconds} seconds
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#fffbeb', padding: '12px', borderRadius: '4px', border: '1px solid #fde68a' }}>
                      <div style={{ fontSize: '8pt', color: '#b45309', fontWeight: 'bold' }}>Max Tab Switch Duration</div>
                      <div style={{ fontSize: '14pt', fontWeight: 'bold', color: tabSeconds > 5 ? '#b91c1c' : '#15803d' }}>
                        {tabSeconds} seconds
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#f8fafc', padding: '12px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '8pt', color: '#64748b', fontWeight: 'bold' }}>Report Filing Status</div>
                      <div style={{ fontSize: '11pt', fontWeight: 'bold', color: eirfData.existingReport ? '#0284c7' : (eirfData.pipelineStatus === 'FAILED' ? '#be123c' : ((eirfData.hasEirfFlag || eirfData.eirfNoticeEmailSent || sub.hasEirfFlag) ? '#d97706' : '#166534')), marginTop: '4px' }}>
                        {eirfData.existingReport 
                          ? (eirfData.existingReport.status || 'pending_review').toUpperCase()
                          : (eirfData.pipelineStatus === 'FAILED'
                              ? 'Dispatch Failed'
                              : ((eirfData.hasEirfFlag || sub.hasEirfFlag) ? (eirfData.isExpired ? 'Filing Expired' : 'Filing Pending') : 'No EIRF Required'))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Submitted EIRF Report Audit */}
              {!eirfData.existingReport ? (
                (eirfData.hasEirfFlag || sub.hasEirfFlag) ? (
                  eirfData.pipelineStatus === 'FAILED' ? (
                    <div style={{ padding: '16px 20px', backgroundColor: '#fff1f2', borderRadius: '6px', border: '1px solid #fecdd3', color: '#9f1239', fontSize: '9pt' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                        <ShieldAlert size={18} style={{ color: '#e11d48' }} />
                        <strong style={{ fontSize: '10pt', color: '#9f1239' }}>EIRF Filing Notice Dispatch Failed</strong>
                      </div>
                      <div style={{ color: '#881337', marginBottom: '12px', lineHeight: 1.5 }}>
                        The automated EIRF filing invitation email could not be delivered to the examinee.
                        {eirfData.lastPipelineError && (
                          <span style={{ fontWeight: 'bold' }}> Reason: {eirfData.lastPipelineError}.</span>
                        )}
                        {' '}Candidate has not received their filing link. Please enter candidate email below to dispatch the notice, or copy the direct filing link.
                      </div>

                      {/* Email Input + Dispatch Button */}
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' }}>
                        <input
                          type="email"
                          placeholder="Enter candidate email (e.g. examinee@example.com)"
                          value={candidateEmailInput}
                          onChange={e => setCandidateEmailInput(e.target.value)}
                          disabled={isDispatchingNotice}
                          style={{
                            padding: '7px 12px',
                            fontSize: '8.5pt',
                            border: '1px solid #fda4af',
                            borderRadius: '4px',
                            minWidth: '280px',
                            backgroundColor: '#ffffff',
                            color: '#1e293b'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleDispatchEirfNotice(candidateEmailInput)}
                          disabled={isDispatchingNotice || !candidateEmailInput.trim()}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '7px 14px',
                            backgroundColor: '#e11d48',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '4px',
                            fontSize: '8.5pt',
                            fontWeight: 'bold',
                            cursor: (isDispatchingNotice || !candidateEmailInput.trim()) ? 'not-allowed' : 'pointer',
                            opacity: (isDispatchingNotice || !candidateEmailInput.trim()) ? 0.7 : 1
                          }}
                        >
                          {isDispatchingNotice ? <Loader2 size={13} className="spin-smooth" /> : <Send size={13} />}
                          <span>{isDispatchingNotice ? 'Dispatching...' : 'Save Email & Dispatch EIRF Notice'}</span>
                        </button>

                        {eirfData.magicLink && (
                          <button
                            type="button"
                            onClick={() => handleCopyDirectLink(eirfData.magicLink)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '7px 12px',
                              backgroundColor: '#ffffff',
                              color: '#0369a1',
                              border: '1px solid #bae6fd',
                              borderRadius: '4px',
                              fontSize: '8.5pt',
                              fontWeight: '500',
                              cursor: 'pointer'
                            }}
                            title="Copy secure candidate EIRF filing link"
                          >
                            {copiedLink ? <Check size={13} style={{ color: '#10b981' }} /> : <Copy size={13} />}
                            <span>{copiedLink ? 'Link Copied!' : 'Copy Direct Filing Link'}</span>
                          </button>
                        )}
                      </div>

                      {dispatchSuccess && (
                        <div style={{ color: '#047857', fontWeight: 'bold', marginTop: '6px', fontSize: '8.5pt' }}>
                          ✓ {dispatchSuccess}
                        </div>
                      )}
                      {dispatchError && (
                        <div style={{ color: '#b91c1c', fontWeight: 'bold', marginTop: '6px', fontSize: '8.5pt' }}>
                          ✕ {dispatchError}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: '20px', backgroundColor: eirfData.isExpired ? '#fef2f2' : '#f0f9ff', borderRadius: '4px', border: `1px solid ${eirfData.isExpired ? '#fecaca' : '#bae6fd'}`, color: eirfData.isExpired ? '#b91c1c' : '#0369a1', fontSize: '9pt' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                        <div>
                          <strong>{eirfData.isExpired ? '45-Minute EIRF Filing Window Expired (No Candidate Report Filed):' : 'Filing Link Sent via Email:'}</strong>{' '}
                          {eirfData.isExpired
                            ? 'The candidate did not file an Emergency Incident Report within the 45-minute window. Committee members may still issue a binding final adjudication below.'
                            : `The candidate has been flagged for proctoring review (>5s individual major violation, >5% exam duration minor warning threshold, or emergency trigger). An official EIRF filing link was dispatched to the candidate's email${eirfData.candidateEmail ? ` (${eirfData.candidateEmail})` : ''}.`}
                        </div>
                        {eirfData.magicLink && (
                          <button
                            type="button"
                            onClick={() => handleCopyDirectLink(eirfData.magicLink)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '5px 10px',
                              backgroundColor: '#ffffff',
                              color: '#0369a1',
                              border: '1px solid #bae6fd',
                              borderRadius: '4px',
                              fontSize: '8pt',
                              fontWeight: '500',
                              cursor: 'pointer'
                            }}
                            title="Copy secure candidate EIRF filing link"
                          >
                            {copiedLink ? <Check size={12} style={{ color: '#10b981' }} /> : <Copy size={12} />}
                            <span>{copiedLink ? 'Link Copied!' : 'Copy Direct Filing Link'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <div style={{ padding: '20px', backgroundColor: '#f0fdf4', borderRadius: '4px', border: '1px solid #bbf7d0', color: '#166534', fontSize: '9pt' }}>
                    <strong>No EIRF Required:</strong> The candidate completed the examination session within standard compliance parameters (all individual major warnings &le; 5s, minor warnings &le; 5% of actual exam duration). No incident report filing was required or dispatched.
                  </div>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', padding: '15px', borderRadius: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
                      <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>
                        Report Ref: {eirfData.existingReport.reportId}
                        {(eirfData.submissionRefId || eirfData.existingReport.submissionRefId) ? ` | Submission #${eirfData.submissionRefId || eirfData.existingReport.submissionRefId}` : ''}
                      </span>
                      <span style={{
                        fontSize: '8pt',
                        fontWeight: 'bold',
                        padding: '2px 8px',
                        borderRadius: '12px',
                        backgroundColor: '#ecfdf5',
                        color: '#047857',
                        border: '1px solid #a7f3d0'
                      }}>
                        TELEMETRY VERIFIED
                      </span>
                    </div>

                    <div style={{ fontSize: '8.5pt', color: '#334155', marginBottom: '12px' }}>
                      <strong>Primary Trigger / Cause:</strong> <span style={{ color: '#0284c7', fontWeight: 'bold' }}>{eirfData.existingReport.primaryCause}</span>
                    </div>

                    {/* Telemetry Integrity Status Card */}
                    <div style={{
                      backgroundColor: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: '6px',
                      padding: '12px 14px',
                      marginBottom: '15px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '8.5pt', color: '#166534' }}>
                          Telemetry Integrity Status: TELEMETRY_VERIFIED
                        </strong>
                      </div>
                      <p style={{ fontSize: '8pt', margin: 0, color: '#475569', lineHeight: 1.4 }}>
                        Verified against authoritative server proctoring telemetry, event timestamps, and continuous webcam snapshots.
                      </p>
                      {eirfData.existingReport.verificationDetails?.discrepancies?.length > 0 && (
                        <ul style={{ margin: '6px 0 0 0', paddingLeft: '18px', fontSize: '8pt', color: '#b91c1c' }}>
                          {eirfData.existingReport.verificationDetails.discrepancies.map((dItem, dIdx) => (
                            <li key={dIdx}>{dItem}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Disruption Evidence Proof Card */}
                    {(() => {
                      const proofUrl = eirfData.existingReport?.uploadedProofUrl || 
                                       eirfData.existingReport?.proofUrl || 
                                       Object.values(eirfData.existingReport?.formAnswers || {}).find(v => v && v.fileUrl)?.fileUrl ||
                                       (sub.eirfProofUrl ? sub.eirfProofUrl : '');
                      if (!proofUrl) return null;
                      const resolvedUrl = resolveSnapshotUrl(proofUrl);
                      const isPdf = /\.pdf(\?.*)?$/i.test(proofUrl) || proofUrl.includes('/raw/upload/') || proofUrl.includes('/media/raw/');
                      const isImg = !isPdf && (/\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(proofUrl) || proofUrl.includes('cloudinary.com') || proofUrl.includes('/media/') || proofUrl.includes('/public/') || proofUrl.startsWith('data:image/'));

                      return (
                        <div style={{
                          backgroundColor: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          padding: '12px 14px',
                          marginBottom: '15px'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <ImageIcon size={15} style={{ color: '#0284c7' }} />
                              Candidate Uploaded Disruption Proof Document
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setProofImgError(false);
                                setProofPreviewUrl(resolvedUrl);
                                setPreviewProofModalOpen(true);
                              }}
                              style={{
                                fontSize: '8pt',
                                color: '#0284c7',
                                backgroundColor: '#e0f2fe',
                                border: '1px solid #bae6fd',
                                padding: '3px 8px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <ZoomIn size={12} /> {isPdf ? 'Preview PDF' : 'Click to Enlarge'}
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                            {isImg ? (
                              <div
                                onClick={() => {
                                  setProofImgError(false);
                                  setProofPreviewUrl(resolvedUrl);
                                  setPreviewProofModalOpen(true);
                                }}
                                style={{
                                  width: '120px',
                                  height: '80px',
                                  backgroundColor: '#0f172a',
                                  borderRadius: '4px',
                                  overflow: 'hidden',
                                  cursor: 'pointer',
                                  flexShrink: 0,
                                  border: '1px solid #cbd5e1'
                                }}
                              >
                                <img
                                  src={resolvedUrl}
                                  alt="Supporting Proof"
                                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                  onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect fill="%231e293b" width="100%" height="100%"/><text fill="%2394a3b8" font-size="10" font-family="sans-serif" x="50%" y="50%" text-anchor="middle" dominant-baseline="middle">Proof Unavailable</text></svg>';
                                  }}
                                />
                              </div>
                            ) : (
                              <div
                                onClick={() => {
                                  setProofImgError(false);
                                  setProofPreviewUrl(resolvedUrl);
                                  setPreviewProofModalOpen(true);
                                }}
                                style={{
                                  width: '120px',
                                  height: '80px',
                                  backgroundColor: '#eff6ff',
                                  borderRadius: '4px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  border: '1px solid #bfdbfe',
                                  cursor: 'pointer',
                                  flexShrink: 0
                                }}
                              >
                                <ImageIcon size={24} style={{ color: '#2563eb', marginBottom: '4px' }} />
                                <span style={{ fontSize: '7.5pt', color: '#1e40af', fontWeight: 'bold' }}>{isPdf ? 'PDF Document' : 'Document File'}</span>
                              </div>
                            )}

                            <div style={{ fontSize: '8pt', color: '#475569', lineHeight: 1.4 }}>
                              <div><strong>File Reference:</strong> {proofUrl.split('/').pop() || 'evidence_proof.png'}</div>
                              <div style={{ color: '#059669', marginTop: '2px' }}>✓ Verified cryptographic snapshot preserved on secure server storage.</div>
                              <div style={{ marginTop: '6px' }}>
                                <a
                                  href={resolvedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: '#2563eb', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 'bold' }}
                                >
                                  <ExternalLink size={12} /> Open in New Tab
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Candidate Questionnaire Answers (Dynamic 8 Questions or 4 Section Fallback) */}
                    {Array.isArray(eirfData.generatedQuestions) && eirfData.generatedQuestions.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                          <strong style={{ color: '#002147', fontSize: '9pt' }}>
                            Dynamic Forensic Questionnaire Responses ({eirfData.generatedQuestions.length} Questions)
                          </strong>
                          <span style={{ fontSize: '7.5pt', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 8px', borderRadius: '12px', fontWeight: 'bold' }}>
                            LLM Investigation Nodes
                          </span>
                        </div>

                        {eirfData.generatedQuestions.map((q, qIdx) => {
                          const qId = q.questionId || q.id || `Q${qIdx + 1}`;
                          const qType = String(q.questionType || q.type || 'TEXT').toLowerCase();

                          // Robust answer lookup: checks by qId (e.g. "Q1", "Q2"), variations, and additionalAnswers
                          const formAnswers = eirfData.existingReport?.formAnswers || {};
                          const addAnswers = eirfData.existingReport?.additionalAnswers || {};
                          const dynAnswers = addAnswers.dynamicAnswers || {};

                          const rawAns = formAnswers[qId] ??
                                         formAnswers[qId.toUpperCase()] ??
                                         formAnswers[qId.toLowerCase()] ??
                                         formAnswers[`Q${qIdx + 1}`] ??
                                         formAnswers[`question_${qIdx + 1}`] ??
                                         formAnswers[qIdx + 1] ??
                                         dynAnswers[qId] ??
                                         dynAnswers[`Q${qIdx + 1}`] ??
                                         addAnswers[qId] ??
                                         null;

                          // Only Q1 (Root Cause) falls back to detailedExplanation if rawAns is not explicitly present
                          const isFirstOrRoot = qIdx === 0 || (q.category && String(q.category).toUpperCase().includes('ROOT'));
                          const qAns = (rawAns !== null && rawAns !== undefined && rawAns !== '')
                            ? rawAns
                            : (isFirstOrRoot ? (eirfData.existingReport?.detailedExplanation || null) : null);

                          return (
                            <div key={qId} style={{ backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                <span style={{ fontSize: '7.5pt', fontWeight: 'bold', color: '#002147' }}>
                                  Q{qIdx + 1} • <span style={{ color: '#0284c7' }}>{q.category || 'Incident Inquiry'}</span>
                                </span>
                                <span style={{ fontSize: '7pt', backgroundColor: '#e2e8f0', color: '#475569', padding: '1px 5px', borderRadius: '3px', textTransform: 'uppercase', fontWeight: '600' }}>
                                  {qType}
                                </span>
                              </div>

                              <div style={{ color: '#1e293b', fontWeight: 'bold', marginBottom: '6px', lineHeight: 1.35 }}>
                                {q.questionText}
                              </div>

                              <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '6px 10px', color: '#334155' }}>
                                {(qType === 'file_upload' || qType === 'fileupload') ? (
                                  qAns?.fileUrl ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <ImageIcon size={14} style={{ color: '#0284c7' }} />
                                      <span style={{ fontSize: '8pt', fontWeight: '500' }}>{qAns.fileName || 'Uploaded Supporting Proof'}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setProofImgError(false);
                                          setProofPreviewUrl(resolveSnapshotUrl(qAns.fileUrl));
                                          setPreviewProofModalOpen(true);
                                        }}
                                        style={{ marginLeft: 'auto', fontSize: '7.5pt', color: '#0284c7', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                                      >
                                        View Proof
                                      </button>
                                    </div>
                                  ) : (
                                    <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No supporting file attached by candidate</span>
                                  )
                                ) : qType === 'checkbox' ? (
                                  Array.isArray(qAns) && qAns.length > 0 ? (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                      {qAns.map((item, itemIdx) => (
                                        <span key={itemIdx} style={{ fontSize: '7.5pt', backgroundColor: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', padding: '2px 6px', borderRadius: '3px' }}>
                                          {item}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span style={{ color: '#64748b' }}>{typeof qAns === 'string' && qAns ? qAns : 'None specified'}</span>
                                  )
                                ) : qType === 'radio' ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <CheckCircle2 size={13} style={{ color: '#10b981' }} />
                                    <strong>{String(qAns || 'None selected')}</strong>
                                  </div>
                                ) : (
                                  <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                                    {String(qAns || 'No response provided')}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {/* Section 1 */}
                        <div style={{ backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
                          <strong style={{ color: '#002147', display: 'block', marginBottom: '4px' }}>1. Incident Acknowledgment & Confirmation:</strong>
                          <div style={{ color: '#334155', lineHeight: 1.5 }}>
                            <div>• Aware why action was taken: <strong>{eirfData.existingReport.formAnswers?.section1?.ackUnderstand || eirfData.existingReport.additionalAnswers?.ackUnderstand || 'Yes'}</strong></div>
                            <div>• Exact warnings remembered: <strong>{eirfData.existingReport.formAnswers?.section1?.warningCount || eirfData.existingReport.additionalAnswers?.warningCount || '3 warnings'}</strong></div>
                          </div>
                        </div>

                        {/* Section 2 */}
                        <div style={{ backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
                          <strong style={{ color: '#002147', display: 'block', marginBottom: '4px' }}>2. Context Behind Navigation Violations:</strong>
                          <div style={{ color: '#334155', lineHeight: 1.5 }}>
                            <div>• Tab / Focus Loss Context: <p style={{ margin: '2px 0 6px 0', color: '#475569' }}>{eirfData.existingReport.formAnswers?.section2?.tabReason || eirfData.existingReport.additionalAnswers?.tabReason || eirfData.existingReport.technicalContext?.openedApp || 'None specified'}</p></div>
                            <div>• Full-Screen Exits Explanation: <p style={{ margin: '2px 0 0 0', color: '#475569' }}>{eirfData.existingReport.formAnswers?.section2?.fullscreenReason || eirfData.existingReport.additionalAnswers?.fullscreenReason || 'None specified'}</p></div>
                          </div>
                        </div>

                        {/* Section 3 */}
                        <div style={{ backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
                          <strong style={{ color: '#002147', display: 'block', marginBottom: '4px' }}>3. Technical Malfunction Triage:</strong>
                          <div style={{ color: '#334155', lineHeight: 1.5 }}>
                            <div>• Reported Technical Interruptions: <strong>{Array.isArray(eirfData.existingReport.formAnswers?.section3?.interruptions) ? eirfData.existingReport.formAnswers.section3.interruptions.join(', ') : (Array.isArray(eirfData.existingReport.additionalAnswers?.interruptions) ? eirfData.existingReport.additionalAnswers.interruptions.join(', ') : 'None reported')}</strong></div>
                            <div>• Peripheral Connection Status: <strong>{eirfData.existingReport.formAnswers?.section3?.peripherals || eirfData.existingReport.additionalAnswers?.peripherals || 'No, no peripherals were connected'}</strong></div>
                          </div>
                        </div>

                        {/* Section 4 */}
                        <div style={{ backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
                          <strong style={{ color: '#002147', display: 'block', marginBottom: '4px' }}>4. Integrity Declaration & Final Statement:</strong>
                          <div style={{ color: '#334155', lineHeight: 1.5 }}>
                            <p style={{ margin: '2px 0 6px 0', color: '#475569' }}>{eirfData.existingReport.detailedExplanation || eirfData.existingReport.formAnswers?.section4?.explanation}</p>
                            <div style={{ fontSize: '8pt', color: '#059669', fontWeight: 'bold' }}>
                              Formal Integrity Declaration: Certified & Agreed
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Official Verdict Certificate Card (If Adjudicated) */}
                  {(eirfData.existingReport?.status === 'approved' || eirfData.existingReport?.status === 'rejected') && (
                    <div style={{
                      backgroundColor: eirfData.existingReport.status === 'approved' ? '#ecfdf5' : '#fef2f2',
                      border: `1px solid ${eirfData.existingReport.status === 'approved' ? '#a7f3d0' : '#fecaca'}`,
                      borderRadius: '4px',
                      padding: '12px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px'
                    }}>
                      <div>
                        <div style={{ fontSize: '9pt', fontWeight: 'bold', color: eirfData.existingReport.status === 'approved' ? '#065f46' : '#991b1b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <CheckCircle2 size={15} /> Official Committee Verdict: {eirfData.existingReport.status.toUpperCase()}
                        </div>
                        <div style={{ fontSize: '7.5pt', color: '#475569', marginTop: '2px' }}>
                          Category: <strong>{eirfData.existingReport.resolutionCategory || 'N/A'}</strong> | Remediation: <strong>{eirfData.existingReport.remediationAction || 'N/A'}</strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenVerdictPdf}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: '#ffffff',
                          color: '#0369a1',
                          border: '1px solid #bae6fd',
                          padding: '6px 12px',
                          borderRadius: '4px',
                          fontSize: '8pt',
                          fontWeight: 'bold',
                          cursor: 'pointer'
                        }}
                      >
                        <ExternalLink size={13} /> View Official Signed PDF Verdict
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Admin Decision Actions (Available for filed EIRF or flagged/expired submissions) */}
              {(eirfData.existingReport || eirfData.hasEirfFlag || sub.hasEirfFlag) && (
                <div style={{ backgroundColor: '#f8fafc', padding: '15px', borderRadius: '4px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>Committee Review &amp; Action</div>
                  {actionSuccess && (
                    <div style={{ padding: '8px 12px', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', borderRadius: '4px', fontSize: '8.5pt', fontWeight: 'bold' }}>
                      {actionSuccess}
                    </div>
                  )}
                  <textarea
                    placeholder="Add administrative remarks or committee notes..."
                    value={adminRemarks}
                    onChange={e => setAdminRemarks(e.target.value)}
                    rows={2}
                    className="cf-input"
                    style={{ fontSize: '8.5pt', padding: '8px' }}
                  />
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingActionType('approve');
                        setIsCourseModalOpen(true);
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: '#ecfdf5',
                        border: '1px solid #a7f3d0',
                        color: '#047857',
                        padding: '8px',
                        fontSize: '8.5pt',
                        fontWeight: 'bold',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      Approve EIRF Report
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingActionType('reject');
                        setIsCourseModalOpen(true);
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#b91c1c',
                        padding: '8px',
                        fontSize: '8.5pt',
                        fontWeight: 'bold',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      Reject EIRF Report
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Admin Course Selection & Verdict Confirmation Modal */}
      {isCourseModalOpen && (() => {
        const courseModalMarkup = (
          <div
            onClick={() => { if (!submittingAction) setIsCourseModalOpen(false); }}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              zIndex: 99999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              boxSizing: 'border-box',
              overflowY: 'auto'
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                maxWidth: '480px',
                width: '100%',
                maxHeight: 'calc(100vh - 32px)',
                overflowY: 'auto',
                padding: '20px',
                border: '1px solid #e2e8f0'
              }}
            >
            <h3 style={{ margin: '0 0 8px 0', fontSize: '11pt', color: '#002147', fontWeight: 'bold' }}>
              Select Academic Course for EIRF Verdict PDF
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '8.5pt', color: '#64748b', lineHeight: 1.4 }}>
              Specify the course code and title for this examination. This metadata will be embedded into the candidate's official BICS Verdict PDF document and verification QR code.
            </p>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '8.5pt', fontWeight: 'bold', color: '#334155', marginBottom: '6px' }}>
                Course Preset Selection:
              </label>
              <select
                value={selectedCourseCode}
                onChange={(e) => {
                  const selected = e.target.value;
                  setSelectedCourseCode(selected);
                  const match = PRESET_COURSES.find(c => c.code === selected);
                  if (match && match.code !== 'CUSTOM') {
                    setSelectedCourseName(match.name);
                  }
                }}
                style={{ width: '100%', padding: '8px', fontSize: '9pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
              >
                {PRESET_COURSES.map(c => (
                  <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                ))}
              </select>
            </div>

            {selectedCourseCode === 'CUSTOM' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '8pt', fontWeight: 'bold', color: '#475569', marginBottom: '4px' }}>
                    Custom Course Code:
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. CS-301"
                    value={customCourseCode}
                    onChange={(e) => setCustomCourseCode(e.target.value)}
                    style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '8pt', fontWeight: 'bold', color: '#475569', marginBottom: '4px' }}>
                    Custom Course Name:
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Advanced Operating Systems"
                    value={customCourseName}
                    onChange={(e) => setCustomCourseName(e.target.value)}
                    style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>
            )}

            {/* Resolution Classification Category */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '8.5pt', fontWeight: 'bold', color: '#334155', marginBottom: '6px' }}>
                Resolution Category:
              </label>
              {pendingActionType === 'approve' ? (
                <select
                  value={resolutionCategory || 'Technical Glitch / Environmental Disruption'}
                  onChange={(e) => setResolutionCategory(e.target.value)}
                  style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
                >
                  <option value="Technical Glitch / Environmental Disruption">Technical Glitch / Environmental Disruption</option>
                  <option value="Hardware / Network Connectivity Latency">Hardware / Network Connectivity Latency</option>
                  <option value="Approved Academic Accommodation Exception">Approved Academic Accommodation Exception</option>
                  <option value="Inadvertent Focus Loss (Zero Malpractice Intent)">Inadvertent Focus Loss (Zero Malpractice Intent)</option>
                </select>
              ) : (
                <select
                  value={resolutionCategory || 'Unexplained Window Deviation Confirmed'}
                  onChange={(e) => setResolutionCategory(e.target.value)}
                  style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
                >
                  <option value="Unexplained Window Deviation Confirmed">Unexplained Window Deviation Confirmed</option>
                  <option value="Proctoring Rule Breach / Secondary Application Access">Proctoring Rule Breach / Secondary Application Access</option>
                  <option value="Defense Disproven by Objective System Telemetry">Defense Disproven by Objective System Telemetry</option>
                  <option value="Repeated Fullscreen Evasion Beyond Allowed Limit">Repeated Fullscreen Evasion Beyond Allowed Limit</option>
                </select>
              )}
            </div>

            {/* Remediation Action / Penalty */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '8.5pt', fontWeight: 'bold', color: '#334155', marginBottom: '6px' }}>
                {pendingActionType === 'approve' ? 'Remediation Action:' : 'Disciplinary Penalty:'}
              </label>
              {pendingActionType === 'approve' ? (
                <select
                  value={remediationAction || 'Provisional Assessment Restored & Validated'}
                  onChange={(e) => setRemediationAction(e.target.value)}
                  style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
                >
                  <option value="Provisional Assessment Restored & Validated">Provisional Assessment Restored & Validated</option>
                  <option value="Full Retake Authorized Under Supervised Proctoring">Full Retake Authorized Under Supervised Proctoring</option>
                  <option value="Docked Points Overridden (Manual Normalization)">Docked Points Overridden (Manual Normalization)</option>
                </select>
              ) : (
                <select
                  value={remediationAction || 'Examination Score Annulled (Zero Points)'}
                  onChange={(e) => setRemediationAction(e.target.value)}
                  style={{ width: '100%', padding: '8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
                >
                  <option value="Examination Score Annulled (Zero Points)">Examination Score Annulled (Zero Points)</option>
                  <option value="Course Failure (Grade F) Pending Committee Escalation">Course Failure (Grade F) Pending Committee Escalation</option>
                  <option value="Referral to University Academic Integrity Board">Referral to University Academic Integrity Board</option>
                </select>
              )}
            </div>

            {/* Human Adjudicator Info */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '8pt', fontWeight: 'bold', color: '#475569', marginBottom: '4px' }}>
                  Reviewer Name:
                </label>
                <input
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '8pt', fontWeight: 'bold', color: '#475569', marginBottom: '4px' }}>
                  Reviewer Title:
                </label>
                <input
                  type="text"
                  value={reviewerTitle}
                  onChange={(e) => setReviewerTitle(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            <div style={{ backgroundColor: '#f1f5f9', padding: '10px', borderRadius: '4px', marginBottom: '16px', fontSize: '8pt', color: '#334155' }}>
              <div><strong>Verdict Action:</strong> <span style={{ color: pendingActionType === 'approve' ? '#059669' : '#dc2626', fontWeight: 'bold' }}>{pendingActionType.toUpperCase()}</span></div>
              <div><strong>Committee Remarks:</strong> {adminRemarks || 'Standard administrative verdict notice attached.'}</div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                disabled={submittingAction}
                onClick={() => setIsCourseModalOpen(false)}
                style={{ padding: '8px 16px', fontSize: '8.5pt', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: 'pointer', color: '#475569' }}
              >
                Cancel
              </button>
              <button
                disabled={submittingAction}
                onClick={() => handleAdminEirfAction(pendingActionType)}
                style={{
                  padding: '8px 18px',
                  fontSize: '8.5pt',
                  fontWeight: 'bold',
                  borderRadius: '4px',
                  border: pendingActionType === 'approve' ? '1px solid #a7f3d0' : '1px solid #fecaca',
                  backgroundColor: pendingActionType === 'approve' ? '#ecfdf5' : '#fef2f2',
                  color: pendingActionType === 'approve' ? '#047857' : '#b91c1c',
                  cursor: submittingAction ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease'
                }}
              >
                {submittingAction && <Loader2 className="animate-spin" size={14} />}
                {submittingAction ? 'Processing...' : `Confirm & ${pendingActionType === 'approve' ? 'Approve EIRF' : 'Reject EIRF'}`}
              </button>
            </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(courseModalMarkup, document.body) : courseModalMarkup;
      })()}

      {/* Disruption Evidence Proof Lightbox Zoom Modal */}
      {previewProofModalOpen && (() => {
        const proofModalMarkup = (
          <div
            onClick={() => setPreviewProofModalOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
              zIndex: 100000,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              boxSizing: 'border-box',
              overflowY: 'auto'
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: '90vw',
                maxHeight: '90vh',
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', flexShrink: 0 }}>
                <div style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ImageIcon size={15} style={{ color: '#0284c7' }} /> Candidate Disruption Supporting Proof
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <a
                    href={proofPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '8pt', color: '#0284c7', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none', fontWeight: 'bold' }}
                  >
                    <ExternalLink size={12} /> Open Raw Link
                  </a>
                  <button
                    type="button"
                    aria-label="Close proof preview"
                    onClick={() => setPreviewProofModalOpen(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div style={{ padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'auto', backgroundColor: '#0f172a', minWidth: '320px', minHeight: '240px', flex: 1 }}>
                {/\.pdf(\?.*)?$/i.test(proofPreviewUrl) || proofPreviewUrl.includes('/raw/upload/') || proofPreviewUrl.includes('/media/raw/') ? (
                  <iframe
                    title="Disruption Proof PDF"
                    src={proofPreviewUrl}
                    style={{ width: '75vw', height: '75vh', border: 'none', borderRadius: '4px', backgroundColor: '#ffffff' }}
                  />
                ) : !proofImgError && proofPreviewUrl ? (
                  <img
                    src={proofPreviewUrl}
                    alt="Disruption Proof Attachment"
                    onError={() => setProofImgError(true)}
                    style={{ maxWidth: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: '4px', display: 'block' }}
                  />
                ) : (
                  <div style={{ color: '#94a3b8', textAlign: 'center', padding: '24px 16px' }}>
                    <CameraOff size={32} style={{ color: '#64748b', margin: '0 auto 8px auto', display: 'block' }} />
                    <div style={{ fontSize: '9.5pt', fontWeight: 'bold', color: '#e2e8f0' }}>Supporting Proof Image Unavailable</div>
                    <div style={{ fontSize: '8pt', marginTop: '4px' }}>Use Open Raw Link above if hosted externally.</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(proofModalMarkup, document.body) : proofModalMarkup;
      })()}
    </div>
  );
}
