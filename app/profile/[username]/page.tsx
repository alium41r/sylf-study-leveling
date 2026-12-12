import { OpenProfile } from "./OpenProfile";

// Sylf has one profile: the socials profile modal. This address stays so old links and bookmarks still work; it opens
// that modal over the Dashboard.
export default async function ProfileLinkPage(props: { params: Promise<{ username: string }> }) {
  const { username } = await props.params;
  return <OpenProfile username={decodeURIComponent(username)} />;
}
