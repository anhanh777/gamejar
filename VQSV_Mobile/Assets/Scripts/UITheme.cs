using UnityEngine;

namespace VQSV
{
    public static class UITheme
    {
        private static Sprite roundedCard;
        private static Sprite circleSprite;
        private static Sprite ovalShadow;
        private static Sprite whiteSprite;

        public static Sprite WhiteSprite
        {
            get
            {
                if (whiteSprite == null)
                    whiteSprite = Sprite.Create(Texture2D.whiteTexture, new Rect(0, 0, Texture2D.whiteTexture.width, Texture2D.whiteTexture.height), new Vector2(0.5f, 0.5f));
                return whiteSprite;
            }
        }

        public static Sprite RoundedSprite
        {
            get
            {
                if (roundedCard != null) return roundedCard;
                const int size = 32;
                const float r = 8f;
                var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Bilinear;
                tex.wrapMode = TextureWrapMode.Clamp;

                for (int y = 0; y < size; y++)
                {
                    for (int x = 0; x < size; x++)
                    {
                        float dx = Mathf.Max(0f, Mathf.Abs(x - (size - 1) * 0.5f) - ((size - 1) * 0.5f - r));
                        float dy = Mathf.Max(0f, Mathf.Abs(y - (size - 1) * 0.5f) - ((size - 1) * 0.5f - r));
                        float dist = Mathf.Sqrt(dx * dx + dy * dy);
                        float alpha = Mathf.Clamp01(r - dist + 0.5f);
                        // Subtle top-down highlight gradient for depth
                        float shade = Mathf.Lerp(0.92f, 1.0f, (float)y / (size - 1));
                        tex.SetPixel(x, y, new Color(shade, shade, shade, alpha));
                    }
                }
                tex.Apply(false);
                roundedCard = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, new Vector4(10, 10, 10, 10));
                return roundedCard;
            }
        }

        public static Sprite CircleSprite
        {
            get
            {
                if (circleSprite != null) return circleSprite;
                const int size = 64;
                float half = (size - 1) * 0.5f;
                var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Bilinear;
                tex.wrapMode = TextureWrapMode.Clamp;

                for (int y = 0; y < size; y++)
                {
                    for (int x = 0; x < size; x++)
                    {
                        float dist = Vector2.Distance(new Vector2(x, y), new Vector2(half, half));
                        float alpha = Mathf.Clamp01(half - dist + 0.5f);
                        float shade = Mathf.Lerp(0.9f, 1.0f, (float)y / (size - 1));
                        tex.SetPixel(x, y, new Color(shade, shade, shade, alpha));
                    }
                }
                tex.Apply(false);
                circleSprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f));
                return circleSprite;
            }
        }

        public static Sprite OvalShadowSprite
        {
            get
            {
                if (ovalShadow != null) return ovalShadow;
                const int w = 64;
                const int h = 32;
                var tex = new Texture2D(w, h, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Bilinear;
                tex.wrapMode = TextureWrapMode.Clamp;

                for (int y = 0; y < h; y++)
                {
                    for (int x = 0; x < w; x++)
                    {
                        float nx = (x - (w - 1) * 0.5f) / (w * 0.48f);
                        float ny = (y - (h - 1) * 0.5f) / (h * 0.48f);
                        float d = Mathf.Sqrt(nx * nx + ny * ny);
                        float a = Mathf.Clamp01(1f - d) * 0.55f;
                        tex.SetPixel(x, y, new Color(0f, 0f, 0f, a));
                    }
                }
                tex.Apply(false);
                ovalShadow = Sprite.Create(tex, new Rect(0, 0, w, h), new Vector2(0.5f, 0.5f));
                return ovalShadow;
            }
        }
    }
}
