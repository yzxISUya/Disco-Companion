using System.Buffers.Binary;
using System.IO.Compression;

namespace DiscoArtExtractor;

/// <summary>
/// Minimal zero-dependency RGBA32 PNG encoder with BGRA->RGBA swizzle, vertical flip,
/// Sprite rectangle cropping, and high-quality area-averaged thumbnail downscaling.
/// </summary>
internal static class PngEncoder
{
    private static readonly byte[] PngSignature = { 137, 80, 78, 71, 13, 10, 26, 10 };
    private static readonly uint[] CrcTable = BuildCrcTable();

    /// <summary>
    /// Converts Unity Texture2D raw RGBA32 bytes (origin bottom-left) into top-down RGBA32 pixels,
    /// optionally cropping to a Unity bottom-left Sprite rectangle.
    /// </summary>
    public static (byte[] Rgba, int Width, int Height) PrepareRgbaTopDown(
        byte[] srcRgba,
        int texWidth,
        int texHeight,
        int cropX = 0,
        int cropY = 0,
        int cropW = 0,
        int cropH = 0)
    {
        if (texWidth <= 0 || texHeight <= 0)
            throw new ArgumentException("Invalid texture dimensions.");

        int expectedLen = texWidth * texHeight * 4;
        if (srcRgba.Length < expectedLen)
            throw new ArgumentException($"Pixel buffer too small: {srcRgba.Length} < {expectedLen}.");

        bool hasCrop = cropW > 0 && cropH > 0;
        int x0 = hasCrop ? Math.Clamp(cropX, 0, texWidth - 1) : 0;
        int y0 = hasCrop ? Math.Clamp(cropY, 0, texHeight - 1) : 0;
        int outW = hasCrop ? Math.Clamp(cropW, 1, texWidth - x0) : texWidth;
        int outH = hasCrop ? Math.Clamp(cropH, 1, texHeight - y0) : texHeight;

        byte[] rgba = new byte[outW * outH * 4];
        int rowBytes = outW * 4;

        // Unity Texture2D row 0 is bottom; PNG row 0 is top.
        // For crop rect in Unity coordinates (x0, y0) from bottom-left:
        // top-most row in Unity is (y0 + outH - 1), bottom-most row is y0.
        for (int dstY = 0; dstY < outH; dstY++)
        {
            int srcY = y0 + (outH - 1 - dstY);
            int srcRowOffset = (srcY * texWidth + x0) * 4;
            int dstRowOffset = dstY * rowBytes;
            Buffer.BlockCopy(srcRgba, srcRowOffset, rgba, dstRowOffset, rowBytes);
        }

        return (rgba, outW, outH);
    }

    /// <summary>
    /// Downscales a top-down RGBA32 image to fit within maxEdge while preserving aspect ratio,
    /// using box/area averaging for clean anti-aliased thumbnails.
    /// </summary>
    public static (byte[] Rgba, int Width, int Height) ResizeToFit(
        byte[] srcRgba,
        int srcW,
        int srcH,
        int maxEdge)
    {
        if (maxEdge <= 0 || (srcW <= maxEdge && srcH <= maxEdge))
            return (srcRgba, srcW, srcH);

        double scale = Math.Min((double)maxEdge / srcW, (double)maxEdge / srcH);
        int dstW = Math.Max(1, (int)Math.Round(srcW * scale));
        int dstH = Math.Max(1, (int)Math.Round(srcH * scale));
        byte[] dst = new byte[dstW * dstH * 4];

        double xRatio = (double)srcW / dstW;
        double yRatio = (double)srcH / dstH;

        for (int dy = 0; dy < dstH; dy++)
        {
            double sy0 = dy * yRatio;
            double sy1 = Math.Min(srcH, (dy + 1) * yRatio);
            int iy0 = (int)Math.Floor(sy0);
            int iy1 = Math.Max(iy0 + 1, (int)Math.Ceiling(sy1));
            if (iy1 > srcH) iy1 = srcH;

            for (int dx = 0; dx < dstW; dx++)
            {
                double sx0 = dx * xRatio;
                double sx1 = Math.Min(srcW, (dx + 1) * xRatio);
                int ix0 = (int)Math.Floor(sx0);
                int ix1 = Math.Max(ix0 + 1, (int)Math.Ceiling(sx1));
                if (ix1 > srcW) ix1 = srcW;

                double rSum = 0, gSum = 0, bSum = 0, aSum = 0, wSum = 0;
                for (int sy = iy0; sy < iy1; sy++)
                {
                    double wy = Math.Min(sy + 1, sy1) - Math.Max(sy, sy0);
                    if (wy <= 0) continue;
                    int rowBase = sy * srcW * 4;
                    for (int sx = ix0; sx < ix1; sx++)
                    {
                        double wx = Math.Min(sx + 1, sx1) - Math.Max(sx, sx0);
                        if (wx <= 0) continue;
                        double w = wx * wy;
                        int idx = rowBase + sx * 4;
                        double a = srcRgba[idx + 3];
                        // Premultiply alpha to avoid dark fringes around transparent edges
                        rSum += srcRgba[idx] * a * w;
                        gSum += srcRgba[idx + 1] * a * w;
                        bSum += srcRgba[idx + 2] * a * w;
                        aSum += a * w;
                        wSum += w;
                    }
                }

                int outIdx = (dy * dstW + dx) * 4;
                if (aSum > 1e-6 && wSum > 1e-6)
                {
                    dst[outIdx] = (byte)Math.Clamp(Math.Round(rSum / aSum), 0, 255);
                    dst[outIdx + 1] = (byte)Math.Clamp(Math.Round(gSum / aSum), 0, 255);
                    dst[outIdx + 2] = (byte)Math.Clamp(Math.Round(bSum / aSum), 0, 255);
                    dst[outIdx + 3] = (byte)Math.Clamp(Math.Round(aSum / wSum), 0, 255);
                }
            }
        }

        return (dst, dstW, dstH);
    }

    public static void WritePngFile(string path, byte[] rgba, int width, int height, CompressionLevel compression = CompressionLevel.Fastest)
    {
        string? dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir))
            Directory.CreateDirectory(dir);

        string tmpPath = path + ".tmp";
        using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536))
        {
            WritePng(fs, rgba, width, height, compression);
        }
        File.Move(tmpPath, path, overwrite: true);
    }

    public static void WritePng(Stream output, byte[] rgba, int width, int height, CompressionLevel compression = CompressionLevel.Fastest)
    {
        output.Write(PngSignature, 0, PngSignature.Length);

        // IHDR
        byte[] ihdr = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(ihdr.AsSpan(0, 4), width);
        BinaryPrimitives.WriteInt32BigEndian(ihdr.AsSpan(4, 4), height);
        ihdr[8] = 8; // bit depth
        ihdr[9] = 6; // color type: RGBA
        ihdr[10] = 0; // compression: deflate
        ihdr[11] = 0; // filter: adaptive
        ihdr[12] = 0; // interlace: none
        WriteChunk(output, "IHDR"u8, ihdr);

        // IDAT (filter byte 1 = Sub gives noticeably smaller PNGs for painterly art while staying fast)
        int stride = width * 4;
        byte[] filteredRow = new byte[1 + stride];
        using (var idatMs = new MemoryStream(Math.Max(1024, stride * height / 3)))
        {
            using (var zlib = new ZLibStream(idatMs, compression, leaveOpen: true))
            {
                for (int y = 0; y < height; y++)
                {
                    int rowStart = y * stride;
                    filteredRow[0] = 1; // Sub filter
                    for (int i = 0; i < 4 && i < stride; i++)
                    {
                        filteredRow[1 + i] = rgba[rowStart + i];
                    }
                    for (int i = 4; i < stride; i++)
                    {
                        filteredRow[1 + i] = unchecked((byte)(rgba[rowStart + i] - rgba[rowStart + i - 4]));
                    }
                    zlib.Write(filteredRow, 0, filteredRow.Length);
                }
            }
            WriteChunk(output, "IDAT"u8, idatMs.GetBuffer().AsSpan(0, (int)idatMs.Length));
        }

        // IEND
        WriteChunk(output, "IEND"u8, ReadOnlySpan<byte>.Empty);
    }

    private static void WriteChunk(Stream output, ReadOnlySpan<byte> type, ReadOnlySpan<byte> data)
    {
        Span<byte> lenBuf = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(lenBuf, data.Length);
        output.Write(lenBuf);
        output.Write(type);
        if (!data.IsEmpty)
            output.Write(data);

        uint crc = 0xFFFFFFFFu;
        crc = UpdateCrc(crc, type);
        crc = UpdateCrc(crc, data);
        crc ^= 0xFFFFFFFFu;

        Span<byte> crcBuf = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(crcBuf, crc);
        output.Write(crcBuf);
    }

    private static uint[] BuildCrcTable()
    {
        uint[] table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            uint c = n;
            for (int k = 0; k < 8; k++)
            {
                c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            }
            table[n] = c;
        }
        return table;
    }

    private static uint UpdateCrc(uint crc, ReadOnlySpan<byte> data)
    {
        foreach (byte b in data)
        {
            crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
        }
        return crc;
    }
}
