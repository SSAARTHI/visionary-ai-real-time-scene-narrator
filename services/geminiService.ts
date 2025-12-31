
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { SceneAnalysis } from "../types";

const API_KEY = process.env.API_KEY || "";

export class GeminiService {
  private ai: any;

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: API_KEY });
  }

  async describeScene(base64Image: string, previousDescription: string): Promise<SceneAnalysis> {
    const response = await this.ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { 
              text: `MISSION: Provide a real-time autonomous description of this webcam stream.
CRITICAL: A person is likely sitting right in front of this camera. Focus on their face, hands, posture, and activity.
BEHAVIOR RULE: If NO person is visible, do NOT say "no person visible" or "no one is here". Instead, focus entirely on describing the visible objects, furniture, and the environment in detail.
Do NOT describe a black screen unless it is truly, visually certain.

Guided questions for your internal reasoning:
1. Is a person visible? (Check for face, hair, shoulders, hands).
2. What are they doing? (Sitting, waving, coding, touching face, gesturing).
3. If no person, what objects are clearly visible? (laptop, notebook, pen, bottle, desk details).
4. Has the scene or activity changed significantly since: "${previousDescription || 'None'}"?

Construct a natural, single-sentence 'finalDescription'.
Prioritize movements and gestures. If the scene is static, use a continuity phrase.`
            },
            { inlineData: { mimeType: "image/jpeg", data: base64Image } }
          ]
        }
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isPersonVisible: { type: Type.BOOLEAN },
            personCount: { type: Type.INTEGER },
            personLocation: { type: Type.STRING },
            activity: { 
              type: Type.STRING, 
              enum: ["sitting", "standing", "typing", "looking_at_screen", "gesturing", "other"] 
            },
            activityDetail: { type: Type.STRING },
            visibleObjects: { type: Type.ARRAY, items: { type: Type.STRING } },
            hasSignificantChange: { type: Type.BOOLEAN },
            finalDescription: { type: Type.STRING }
          },
          required: ["isPersonVisible", "personCount", "personLocation", "activity", "visibleObjects", "hasSignificantChange", "finalDescription"]
        }
      }
    });

    try {
      return JSON.parse(response.text);
    } catch (e) {
      console.error("JSON Parse Error:", response.text);
      throw new Error("Intelligence module returned malformed data.");
    }
  }

  async narrateText(text: string): Promise<string> {
    const response = await this.ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Narrate concisely: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
        }
      }
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioData) throw new Error("Voice synthesis failed.");
    return audioData;
  }
}
