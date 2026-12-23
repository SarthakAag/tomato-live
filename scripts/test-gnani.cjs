require("dotenv").config();

async function main() {
    const apiKey = process.env.GNANI_API_KEY;
    const baseUrl = process.env.GNANI_BASE_URL || "https://api.vachana.ai/v1";
    const model = process.env.GNANI_MODEL || "gnani-evon-3.5";

    if (!apiKey) {
        throw new Error("GNANI_API_KEY is missing from .env");
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model,
            messages: [
                {
                    role: "system",
                    content: "You are Tomato Live's customer support assistant. Reply briefly."
                },
                {
                    role: "user",
                    content: "Say hello and introduce yourself in one sentence."
                }
            ],
            reasoning_effort: "none",
            max_tokens: 128
        })
    });

    const result = await response.json();

    if (!response.ok) {
        console.error("Gnani API error:", response.status, result);
        process.exitCode = 1;
        return;
    }

    console.log("\nGnani API response:");
    console.log(result.choices?.[0]?.message?.content);
    console.log("\nToken usage:", result.usage);
}

main().catch(console.error);
