package app.irlaround.api.common;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Marks a controller whose successful writes (anything but GET, HEAD or OPTIONS) can change what anonymous visitors see: events,
 * venues, cities, collections and the like. Caches of public content are dropped after each of them.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
public @interface ChangesPublicContent { }
