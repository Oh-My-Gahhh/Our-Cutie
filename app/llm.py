import os
from openai import AsyncOpenAI

URLS = {
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/",
    "openrouter": "https://openrouter.ai/api/v1",
    "nvidia": "https://integrate.api.nvidia.com/v1",
    "deepseek": "https://api.deepseek.com",
}


async def stream_reply(messages):
    order = os.getenv("PROVIDER_ORDER", ",".join(URLS)).split(",")
    for name in (n.strip().lower() for n in order):
        key = os.getenv(f"{name.upper()}_API_KEY")
        model = os.getenv(f"{name.upper()}_MODEL")
        if name not in URLS or not key or not model:
            continue
        # DeepSeek thinks by default on some models; turn it off for fast chat
        extra = {"thinking": {"type": "disabled"}} if name == "deepseek" else None
        sent = False
        try:
            async with AsyncOpenAI(api_key=key, base_url=URLS[name], timeout=30, max_retries=0) as client:
                stream = await client.chat.completions.create(
                    model=model, messages=messages, stream=True, extra_body=extra)
                async for chunk in stream:
                    text = chunk.choices[0].delta.content if chunk.choices else None
                    if text:
                        sent = True
                        yield text
            if sent:
                return
        except Exception as e:
            print(f"{name} failed: {e}", flush=True)
            if sent:
                raise
    raise RuntimeError("All providers failed")
