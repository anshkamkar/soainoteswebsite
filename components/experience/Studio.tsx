"use client";

import { Environment, Lightformer } from "@react-three/drei";

const RAINBOW = ["#ff6b6b", "#ffb86b", "#ffe66b", "#7bffb2", "#6bd5ff", "#8f8bff", "#ff8be0"];

/**
 * Procedural studio lighting. The environment is built from Lightformer panels
 * inside a cube render target, so no HDRI download or external asset is needed
 * and the look is identical on every host.
 */
export default function Studio({ quality }: { quality: "high" | "low" }) {
  return (
    <>
      <ambientLight intensity={0.22} />
      <directionalLight position={[3, 6, 6]} intensity={1.15} color="#eef1ff" />
      <directionalLight position={[-5, -3, 2]} intensity={0.35} color="#8f9bff" />

      <Environment resolution={quality === "high" ? 256 : 128} frames={1}>
        <color attach="background" args={["#030308"]} />

        {/* Key strip: the big soft highlight across the top-right of the chrome. */}
        <Lightformer
          form="rect"
          intensity={5.6}
          color="#ffffff"
          position={[4.5, 4, 5]}
          scale={[7, 1.7, 1]}
          target={[0, 0, 0]}
        />
        {/* Tall left fill panel. */}
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#dfe6ff"
          position={[-5.5, 1.5, 3]}
          scale={[2.2, 8, 1]}
          target={[0, 0, 0]}
        />
        {/* Overhead softbox. */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#ffffff"
          position={[0, 6, -2]}
          scale={[7, 1, 1]}
          target={[0, 0, 0]}
        />
        {/* Ring light behind the camera for a clean centre reflection. */}
        <Lightformer
          form="ring"
          intensity={2.2}
          color="#c3ccff"
          position={[0, 0.5, 7]}
          scale={2.6}
          target={[0, 0, 0]}
        />
        {/* Large softbox behind the viewer: this is what makes the front faces read as silver. */}
        <Lightformer
          form="rect"
          intensity={3.5}
          color="#f3f5ff"
          position={[0.6, 1.4, 9]}
          scale={[9.5, 5.4, 1]}
          target={[0, 0, 0]}
        />
        {/* Second, lower highlight strip for the lower arms. */}
        <Lightformer
          form="rect"
          intensity={1.9}
          color="#ffffff"
          position={[-3.4, -3.2, 6]}
          scale={[4.5, 0.9, 1]}
          target={[0, 0, 0]}
        />

        {/* Violet and blue environment panels for the spine's coloured reflections. */}
        <Lightformer
          form="rect"
          intensity={3.6}
          color="#7c5cff"
          position={[-4.5, 2, -4]}
          scale={[3, 5, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#3f7dff"
          position={[4.5, -2.5, -3.5]}
          scale={[3, 4, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.0}
          color="#ffb27a"
          position={[2.5, 3.5, -4.5]}
          scale={[1.6, 2.4, 1]}
          target={[0, 0, 0]}
        />

        {/* Thin rainbow strips: subtle iridescent glints on the chrome. */}
        {quality === "high" &&
          RAINBOW.map((color, index) => (
            <Lightformer
              key={color}
              form="rect"
              intensity={1.5}
              color={color}
              position={[-2.1 + index * 0.46, 1.6 + index * 0.34, 6.2]}
              scale={[0.2, 5.6, 1]}
              target={[0, 0, 0]}
            />
          ))}

        {/* Low back panel so the lower chrome never reflects pure void. */}
        <Lightformer
          form="rect"
          intensity={0.7}
          color="#5b6388"
          position={[0, -5.5, 2]}
          scale={[9, 1.4, 1]}
          target={[0, 0, 0]}
        />
      </Environment>
    </>
  );
}
