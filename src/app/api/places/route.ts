import { NextRequest, NextResponse } from "next/server";
import { requestUser, unauthorised } from "../google-calendar/auth";

/**
 * Location search for meetings, from Google Places (New) Autocomplete.
 * Needs GOOGLE_MAPS_API_KEY (Places API (New) enabled). Without it the location field stays free text.
 */
export async function GET(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return unauthorised();
  const key = process.env.GOOGLE_MAPS_API_KEY;
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!key) return NextResponse.json({ configured: false, places: [] });
  if (query.length < 2) return NextResponse.json({ configured: true, places: [] });

  const response = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      input: query.slice(0, 200),
      // Prefer places around Dubai, like the office calendar.
      locationBias: { circle: { center: { latitude: 25.2048, longitude: 55.2708 }, radius: 50000 } },
      languageCode: "en",
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    suggestions?: Array<{ placePrediction?: { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } }>;
    error?: { message?: string };
  };
  if (!response.ok) return NextResponse.json({ configured: true, places: [], error: data.error?.message ?? "Place search failed." }, { status: 502 });
  const places = (data.suggestions ?? [])
    .map((suggestion) => suggestion.placePrediction)
    .filter((prediction): prediction is NonNullable<typeof prediction> => Boolean(prediction?.text?.text))
    .slice(0, 6)
    .map((prediction) => ({
      id: prediction.placeId ?? prediction.text!.text!,
      name: prediction.structuredFormat?.mainText?.text ?? prediction.text!.text!,
      detail: prediction.structuredFormat?.secondaryText?.text ?? "",
      label: prediction.text!.text!,
    }));
  return NextResponse.json({ configured: true, places });
}
