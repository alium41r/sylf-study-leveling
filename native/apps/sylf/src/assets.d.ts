declare module "*.png" {
  import type { ImageSourcePropType } from "react-native";
  const source: ImageSourcePropType;
  export default source;
}

declare module "*.jpg" {
  const source: number;
  export default source;
}

declare module "*.webp" {
  const source: number;
  export default source;
}
