# Browser flags for the tests. The app renders with WebGPU (SwiftShader's
# software adapter here); GPU=webgl turns WebGPU off to test the WebGL 2 fallback.
import os

WEBGPU = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-vulkan-surface']

def gpu_args(base, visual=False):
    if os.environ.get('GPU') == 'webgl':
        return base + ['--disable-features=WebGPU']
    # Dawn needs SwiftShader's Vulkan here (without it the device is lost at once).
    # A screenshot shows a WebGPU canvas only through the GPU (Vulkan) compositor,
    # where the page's CSS animations pile up, so the visual test rests them; the
    # other tests composite in software, quick, but with the 3D canvas left blank.
    if visual:
        return base + WEBGPU + ['--force-prefers-reduced-motion']
    return base + WEBGPU + ['--disable-gpu-compositing']
