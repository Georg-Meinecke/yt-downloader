import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { MediaInfo } from '../shared/types'

interface FfprobeStream {
  codec_type?: string
  codec_name?: string
  width?: number
  height?: number
  channels?: number
  bit_rate?: string
  duration?: string
  nb_frames?: string
  disposition?: { attached_pic?: number }
}

interface FfprobeFormat {
  duration?: string
  size?: string
  bit_rate?: string
  format_name?: string
}

interface FfprobeJson {
  streams?: FfprobeStream[]
  format?: FfprobeFormat
}

/** Liest Dauer, Streams und Codecs einer Mediendatei. */
export function probeMedia (ffprobePath: string, file: string): Promise<MediaInfo> {
  return new Promise((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message))
          return
        }
        let data: FfprobeJson
        try {
          data = JSON.parse(stdout) as FfprobeJson
        } catch {
          reject(new Error('ffprobe-Ausgabe konnte nicht gelesen werden.'))
          return
        }

        const streams = data.streams ?? []
        const video = streams.find(
          (stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic
        )
        const audio = streams.find((stream) => stream.codec_type === 'audio')
        let size = Number(data.format?.size ?? 0) || 0
        if (!size) {
          try { size = fs.statSync(file).size } catch { size = 0 }
        }

        const duration =
          Number(data.format?.duration ?? 0) ||
          Number(video?.duration ?? 0) ||
          Number(audio?.duration ?? 0) ||
          0

        const IMAGE_FORMATS = new Set([
          'image2', 'png_pipe', 'jpeg_pipe', 'webp_pipe', 'bmp_pipe',
          'gif', 'apng', 'ico', 'tiff_pipe'
        ])
        const IMAGE_CODECS = new Set([
          'png', 'mjpeg', 'webp', 'bmp', 'gif', 'apng', 'tiff', 'jpeg2000'
        ])
        const formatName = (data.format?.format_name ?? '').toLowerCase()
        const isImage =
          IMAGE_FORMATS.has(formatName) ||
          (video !== undefined &&
            audio === undefined &&
            IMAGE_CODECS.has((video.codec_name ?? '').toLowerCase()) &&
            duration <= 0.5 &&
            (video.nb_frames === undefined || video.nb_frames === '1'))

        resolve({
          path: file,
          name: path.basename(file),
          size,
          duration,
          hasVideo: Boolean(video),
          hasAudio: Boolean(audio),
          isImage,
          width: video?.width,
          height: video?.height,
          videoCodec: video?.codec_name,
          audioCodec: audio?.codec_name,
          bitrate: Number(data.format?.bit_rate ?? 0) || undefined,
          channels: audio?.channels
        })
      }
    )
  })
}
