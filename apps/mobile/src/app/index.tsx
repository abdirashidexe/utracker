/**
 * Root entry – decides whether to show Welcome (new user) or the Group
 * screen (returning user with a saved token).
 */
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { loadToken } from "../session/storage";

export default function Root() {
  const [destination, setDestination] = useState<
    "/welcome" | "/group" | null
  >(null);

  useEffect(() => {
    void loadToken().then((t) => {
      setDestination(t ? "/group" : "/welcome");
    });
  }, []);

  if (destination === null) {
    // Brief loading state while SecureStore resolves.
    return <View style={{ flex: 1, backgroundColor: "#fff" }} />;
  }

  return <Redirect href={destination} />;
}
