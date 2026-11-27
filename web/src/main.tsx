import { render } from "preact";
import "@fontsource/inter/400.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/space-grotesk/700.css";
import "./styles/tokens.css";
import { App } from "./ui/App";

const root = document.getElementById("app");
if (!root) throw new Error("missing #app root element");
render(<App />, root);
