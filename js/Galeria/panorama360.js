document.querySelectorAll(".panorama-viewer").forEach(initializePanoramaViewer);

function initializePanoramaViewer(viewer) {
  const canvas = viewer.querySelector("[data-panorama-canvas]");
  const image = viewer.querySelector(".panorama-viewer__fallback");
  const status = viewer.querySelector("[data-panorama-status]");
  const resetButton = viewer
    .closest("section")
    ?.querySelector("[data-panorama-reset]");

  function showFallback(message) {
    status.hidden = false;
    status.textContent = message;
  }

  function initializePanorama() {
    if (!canvas || !image || image.naturalWidth === 0) {
      showFallback("No se pudo cargar la imagen panorámica.");
      return;
    }

    const gl = canvas.getContext("webgl", { antialias: true });

    if (!gl) {
      showFallback(
        "La vista interactiva no está disponible en este navegador. Se muestra la imagen panorámica.",
      );
      return;
    }

    const vertexSource = `
      attribute vec2 a_position;
      varying vec2 v_position;

      void main() {
        v_position = (a_position + 1.0) * 0.5;
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `;

    const fragmentSource = `
      precision mediump float;

      varying vec2 v_position;
      uniform sampler2D u_panorama;
      uniform vec2 u_resolution;
      uniform float u_yaw;
      uniform float u_pitch;
      uniform float u_fieldOfView;

      const float PI = 3.14159265358979323846;

      void main() {
        vec2 screen = (v_position - 0.5) * 2.0;
        screen.y *= -1.0;
        screen.x *= u_resolution.x / u_resolution.y;

        float focalLength = 1.0 / tan(u_fieldOfView * 0.5);
        vec3 direction = normalize(vec3(screen * focalLength, 1.0));

        float pitchCos = cos(u_pitch);
        float pitchSin = sin(u_pitch);
        direction.yz = mat2(pitchCos, -pitchSin, pitchSin, pitchCos) * direction.yz;

        float yawCos = cos(u_yaw);
        float yawSin = sin(u_yaw);
        direction.xz = mat2(yawCos, yawSin, -yawSin, yawCos) * direction.xz;

        float u = atan(direction.x, direction.z) / (2.0 * PI) + 0.5;
        float v = 0.5 - asin(clamp(direction.y, -1.0, 1.0)) / PI;

        gl_FragColor = texture2D(u_panorama, vec2(u, v));
      }
    `;

    function createShader(type, source) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("No se pudo crear el shader del visor.");

      gl.shaderSource(shader, source);
      gl.compileShader(shader);

      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(message || "No se pudo compilar el shader del visor.");
      }

      return shader;
    }

    try {
      const vertexShader = createShader(gl.VERTEX_SHADER, vertexSource);
      const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentSource);
      const program = gl.createProgram();

      if (!program) throw new Error("No se pudo crear el programa del visor.");

      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(
          gl.getProgramInfoLog(program) || "No se pudo enlazar el programa del visor.",
        );
      }

      const positionLocation = gl.getAttribLocation(program, "a_position");
      const resolutionLocation = gl.getUniformLocation(program, "u_resolution");
      const yawLocation = gl.getUniformLocation(program, "u_yaw");
      const pitchLocation = gl.getUniformLocation(program, "u_pitch");
      const fieldOfViewLocation = gl.getUniformLocation(
        program,
        "u_fieldOfView",
      );
      const panoramaLocation = gl.getUniformLocation(program, "u_panorama");

      if (
        positionLocation < 0 ||
        resolutionLocation === null ||
        yawLocation === null ||
        pitchLocation === null ||
        fieldOfViewLocation === null ||
        panoramaLocation === null
      ) {
        throw new Error("Faltan controles necesarios para mostrar la panorámica.");
      }

      const buffer = gl.createBuffer();
      if (!buffer) throw new Error("No se pudo crear el búfer del visor.");

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );

      const texture = gl.createTexture();
      if (!texture) throw new Error("No se pudo crear la textura panorámica.");

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      let yaw = 0;
      let pitch = 0;
      let pointer = null;
      const pressedArrowKeys = new Set();
      let movementFrame = null;
      let previousFrameTime = 0;
      const fieldOfView = (75 * Math.PI) / 180;
      const turnSpeed = 3.6;
      const arrowKeys = new Set([
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
      ]);

      function render() {
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(positionLocation);
        gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(panoramaLocation, 0);
        gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
        gl.uniform1f(yawLocation, yaw);
        gl.uniform1f(pitchLocation, pitch);
        gl.uniform1f(fieldOfViewLocation, fieldOfView);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      function resizeCanvas() {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
        const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }

        render();
      }

      function updateKeyboardMovement(timestamp) {
        movementFrame = null;

        const yawDirection =
          Number(pressedArrowKeys.has("ArrowLeft")) -
          Number(pressedArrowKeys.has("ArrowRight"));
        const pitchDirection =
          Number(pressedArrowKeys.has("ArrowDown")) -
          Number(pressedArrowKeys.has("ArrowUp"));

        if (yawDirection === 0 && pitchDirection === 0) {
          previousFrameTime = 0;
          return;
        }

        const deltaTime =
          previousFrameTime === 0
            ? 0
            : Math.min((timestamp - previousFrameTime) / 1000, 0.05);
        previousFrameTime = timestamp;

        yaw += yawDirection * turnSpeed * deltaTime;
        pitch = Math.max(
          -1.2,
          Math.min(1.2, pitch + pitchDirection * turnSpeed * deltaTime),
        );
        render();
        movementFrame = window.requestAnimationFrame(updateKeyboardMovement);
      }

      function startKeyboardMovement() {
        if (movementFrame !== null) return;

        previousFrameTime = 0;
        movementFrame = window.requestAnimationFrame(updateKeyboardMovement);
      }

      canvas.hidden = false;
      image.hidden = true;
      resizeCanvas();
      window.addEventListener("resize", resizeCanvas);

      canvas.addEventListener("pointerdown", (event) => {
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add("is-dragging");
      });

      canvas.addEventListener("pointermove", (event) => {
        if (!pointer || pointer.id !== event.pointerId) return;

        yaw -= (event.clientX - pointer.x) * 0.005;
        pitch = Math.max(
          -1.2,
          Math.min(1.2, pitch + (event.clientY - pointer.y) * 0.005),
        );
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        render();
      });

      function stopDragging() {
        pointer = null;
        canvas.classList.remove("is-dragging");
      }

      canvas.addEventListener("pointerup", stopDragging);
      canvas.addEventListener("pointercancel", stopDragging);

      canvas.addEventListener("keydown", (event) => {
        if (!arrowKeys.has(event.key)) return;
        event.preventDefault();
        pressedArrowKeys.add(event.key);
        startKeyboardMovement();
      });

      window.addEventListener("keyup", (event) => {
        if (!arrowKeys.has(event.key)) return;

        pressedArrowKeys.delete(event.key);
        if (pressedArrowKeys.size > 0) startKeyboardMovement();
      });

      window.addEventListener("blur", () => {
        pressedArrowKeys.clear();
        previousFrameTime = 0;

        if (movementFrame !== null) {
          window.cancelAnimationFrame(movementFrame);
          movementFrame = null;
        }
      });

      resetButton?.addEventListener("click", () => {
        yaw = 0;
        pitch = 0;
        render();
        canvas.focus();
      });
    } catch (error) {
      console.error("No se pudo inicializar la vista panorámica 360:", error);
      showFallback(
        "No se pudo iniciar la vista interactiva. Se muestra la imagen panorámica.",
      );
    }
  }

  if (image.complete && image.naturalWidth > 0) {
    initializePanorama();
  } else if (image.complete) {
    showFallback("No se pudo cargar la imagen panorámica.");
  } else {
    image.addEventListener("load", initializePanorama, { once: true });
    image.addEventListener(
      "error",
      () => showFallback("No se pudo cargar la imagen panorámica."),
      { once: true },
    );
  }
}
