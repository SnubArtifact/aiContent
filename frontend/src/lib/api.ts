const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export async function apiCall<T = any>(
  endpoint: string,
  method: string = 'GET',
  body?: any,
): Promise<T> {
  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.statusText}`);
    }

    return response.json();
  } catch (error) {
    console.error('API call failed:', error);
    throw error;
  }
}

// Phase 1: Collector
export const collectInstagram = (niche = 'fitness', limit = 10) =>
  apiCall(`/collector/instagram/collect?niche=${niche}&limit=${limit}`, 'POST');
export const collectYouTube = (niche = 'fitness', limit = 10) =>
  apiCall(`/collector/youtube/collect?niche=${niche}&limit=${limit}`, 'POST');
export const collectAll = (niche = 'fitness', limit = 10) =>
  apiCall(`/collector/collect-all?niche=${niche}&limit=${limit}`, 'POST');
export const listCollectedVideos = (platform?: string) =>
  apiCall(platform ? `/collector/videos?platform=${platform}` : '/collector/videos');
export const getCollectorStats = () => apiCall('/collector/stats');

// Phase 2-3: Analysis
export const transcribeVideo = (videoId: string) =>
  apiCall(`/analysis/${videoId}/transcribe`, 'POST');
export const analyzeFrames = (videoId: string) =>
  apiCall(`/analysis/${videoId}/analyze-frames`, 'POST');
export const analyzeVirality = (videoId: string) =>
  apiCall(`/analysis/${videoId}/analyze-virality`, 'POST');
export const processVideo = (videoId: string) =>
  apiCall(`/analysis/${videoId}/process`, 'POST');
export const getAnalysisStatus = (videoId: string) =>
  apiCall(`/analysis/${videoId}/status`);

// Phase 4-5: Patterns & Trends
export const getDashboardStats = () => apiCall('/analytics/dashboard');
export const getTopHooks = (limit = 10) =>
  apiCall(`/patterns/hooks/top?limit=${limit}`);
export const getAllPatterns = (limit = 50) =>
  apiCall(`/patterns/all?limit=${limit}`);
export const getTrends = (weeks = 1) =>
  apiCall(`/patterns/trends?weeks=${weeks}`);
export const searchPatterns = (q: string) =>
  apiCall(`/patterns/search?q=${encodeURIComponent(q)}`);
export const getPatternsAnalytics = () => apiCall('/patterns/analytics');
export const getTrendSummary = (niche?: string) =>
  apiCall(niche ? `/patterns/summary?niche=${niche}` : '/patterns/summary');

// Phase 6: Scripts
export const generateScript = (data: any) =>
  apiCall('/scripts/generate', 'POST', data);
export const listScripts = (niche?: string) =>
  apiCall(niche ? `/scripts?niche=${niche}` : '/scripts');
export const getScript = (id: string) => apiCall(`/scripts/${id}`);
export const generateVeoPrompts = (scriptId: string) =>
  apiCall(`/scripts/${scriptId}/veo-prompts`, 'POST');

// Phase 7-8: Videos
export const listVideos = (niche?: string) =>
  apiCall(niche ? `/videos?niche=${niche}` : '/videos');
export const generateVideo = (scriptId: string) =>
  apiCall('/videos/generate', 'POST', { scriptId });
export const getVideo = (id: string) => apiCall(`/videos/${id}`);

// Phase 10: Rendering
export const renderVideo = (videoId: string) =>
  apiCall(`/rendering/${videoId}/render`, 'POST');
export const generateNarration = (videoId: string, script: string) =>
  apiCall(`/rendering/narration`, 'POST', { videoId, script });
export const getRenderingStatus = (videoId: string) =>
  apiCall(`/rendering/${videoId}/status`);

// Phase 11: Analytics & Learning
export const getLearningInsights = () =>
  apiCall('/analytics/learning-insights');
export const runFeedbackLoop = (videoId: string) =>
  apiCall(`/analytics/video/${videoId}/feedback`, 'POST');
export const simulatePerformance = (videoId: string) =>
  apiCall(`/analytics/video/${videoId}/simulate`, 'POST');

// Automation
export const getAutomationStatus = () => apiCall('/automation/status');
export const enableAutomation = () => apiCall('/automation/enable', 'POST');
export const disableAutomation = () => apiCall('/automation/disable', 'POST');
export const runFullPipeline = (niche = 'fitness', limit = 5) =>
  apiCall(`/automation/run-pipeline?niche=${niche}&limit=${limit}`, 'POST');
export const collectAndAnalyze = (niche = 'fitness', limit = 5) =>
  apiCall(`/automation/collect-and-analyze?niche=${niche}&limit=${limit}`, 'POST');
export const analyzeAll = () => apiCall('/automation/analyze-all', 'POST');
export const clearData = () => apiCall('/automation/clear-data', 'POST');
